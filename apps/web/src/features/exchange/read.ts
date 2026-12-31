// Parse only the geographic content. No external styles, network links, icons or HTML are used.
import {
  createBoard,
  isLetterSidc,
  isNumberSidc,
  letterToNumberSidc,
  loadSymbolTable,
  normaliseLetterSidc,
  TACTICAL_GRAPHICS,
} from '@talcmap/core';
import type { Board, LonLat, SymbolTable } from '@talcmap/core';
import { unzipSync } from 'fflate';
import type { OpenedFile } from '../../platform/index.js';

const MAX_BYTES = 12 * 1024 * 1024;
const MAX_MARKS = 5000;
const MAX_POINTS = 100000;
const LIMIT_ERROR =
  'Choose an overlay up to 12 MB with no more than 5,000 marks and 100,000 points.';

/** Decode only the overlay in a KMZ or MilX archive. Never extract files to disk. */
export function overlayText(bytes: Uint8Array): string {
  if (bytes.byteLength > MAX_BYTES) throw new Error(LIMIT_ERROR);
  if (bytes[0] === 80 && bytes[1] === 75) {
    let remaining = MAX_BYTES;
    let entries = 0;
    const files = unzipSync(bytes, {
      filter(file) {
        if (++entries > 6000) throw new Error('Too many files in the archive.');
        if (!/\.(kml|milxly)$/i.test(file.name)) return false;
        remaining -= Math.max(file.originalSize, file.size);
        if (remaining < 0) throw new Error(LIMIT_ERROR);
        return true;
      },
    });
    const names = Object.keys(files);
    const name = names.find((n) => /^(doc\.kml|layer\.milxly)$/i.test(n)) ?? names[0];
    if (!name) throw new Error('This archive contains no KML or MilX layer.');
    bytes = files[name]!;
  }
  if (bytes.length > MAX_BYTES) throw new Error(LIMIT_ERROR);
  const encoding =
    bytes[0] === 255 && bytes[1] === 254
      ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255
        ? 'utf-16be'
        : 'utf-8';
  return new TextDecoder(encoding, { fatal: true }).decode(bytes);
}

function parse(source: string): Element {
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source))
    throw new Error('Embedded XML declarations are unsupported.');
  const document = new DOMParser().parseFromString(source, 'application/xml');
  if (document.getElementsByTagNameNS('*', 'parsererror').length)
    throw new Error('The overlay is not valid XML.');
  return document.documentElement;
}

const descendants = (node: Element, tag: string): Element[] =>
  Array.from(node.getElementsByTagNameNS('*', tag));
const child = (node: Element, tag: string): Element | undefined =>
  Array.from(node.children).find((el) => el.localName === tag);
const value = (node: Element, tag: string): string => child(node, tag)?.textContent?.trim() ?? '';
const attr = (node: Element, key: string): string => node.getAttribute(key)?.trim() ?? '';
function parent(node: Element, tag: string): Element | undefined {
  for (let el = node.parentElement; el; el = el.parentElement) if (el.localName === tag) return el;
  return undefined;
}

/** Strictly parse a WGS84 longitude and latitude. Missing values are never zero. */
export function coordinate(x?: string, y?: string): LonLat {
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  if (
    !x ||
    !y ||
    !decimal.test(x) ||
    !decimal.test(y) ||
    Math.abs(Number(x)) > 180 ||
    Math.abs(Number(y)) > 90
  )
    throw new Error('A mark has invalid longitude or latitude.');
  return [Number(x), Number(y)];
}
function points(list: string): LonLat[] {
  if (!list) return [];
  const pairs = list.trim().split(/\s+/, MAX_POINTS + 1);
  if (pairs.length > MAX_POINTS) throw new Error(LIMIT_ERROR);
  return pairs.map((pair) => {
    const [lon, lat] = pair.split(',');
    return coordinate(lon, lat);
  });
}
interface Mark {
  layer: string;
  name: string;
  pts: LonLat[];
  area?: boolean;
  sidc?: string;
  higher?: string;
  tactical?: boolean;
  radius?: number;
}

/** Reconstruct one phase on a world map, retaining each source layer as a talc. */
export function importMarks(title: string, marks: Mark[], table: SymbolTable): Board {
  if (!marks.length) throw new Error('No supported marks found in this overlay.');
  if (marks.length > MAX_MARKS || marks.reduce((n, m) => n + m.pts.length, 0) > MAX_POINTS)
    throw new Error(LIMIT_ERROR);
  const layers = Array.from(new Set(marks.map((m) => m.layer || 'Overlay')));
  const board = createBoard({ title, basemap: { kind: 'world' }, talcs: layers });
  const ids = new Map(board.talcs.map((t) => [t.name, t.id]));
  for (const mark of marks) {
    const pts = mark.pts.slice();
    const first = pts[0];
    if (!first) continue;
    const id = 'i' + (board.items.length + 1);
    const talc = ids.get(mark.layer || 'Overlay')!;
    const name = mark.name.slice(0, 500);
    const raw = mark.sidc?.toUpperCase() ?? '';
    const sidc = isLetterSidc(raw) ? normaliseLetterSidc(raw) : isNumberSidc(raw) ? raw : '';
    const tactical = sidc.startsWith('G') || sidc.slice(4, 6) === '25';
    if (pts.length === 1 && sidc && !tactical) {
      board.items.push({
        id,
        talc,
        kind: 'unit',
        sidc,
        designation: name,
        higher: mark.higher ?? '',
        note: '',
        pos: { [board.phases[0]!.id]: first },
      });
      continue;
    }
    if (mark.radius && mark.radius > 0 && mark.radius < 2e7) {
      board.items.push({
        id,
        talc,
        kind: 'graphic',
        type: 'range-ring',
        name,
        pts,
        props: { r1: mark.radius },
      });
      continue;
    }
    const number = sidc.startsWith('G') ? letterToNumberSidc(sidc, table) : { sidc, exact: true };
    // Only known tactical control points should regenerate an editable tactical shape.
    // KML and GPX already hold outlines and must never be expanded into another outline.
    const row =
      mark.tactical && tactical && number?.exact
        ? TACTICAL_GRAPHICS.find(
            (g) => g.d && g.type !== 'axis' && g.d === number.sidc.slice(10, 16),
          )
        : undefined;
    if (row?.rule === 'axis' && pts.length >= 3) {
      const width = pts.pop()!;
      pts.reverse().push(width);
    }
    const area = mark.area || row?.rule === 'area';
    const end = pts[pts.length - 1]!;
    if (area && pts.length > 1 && end[0] === first[0] && end[1] === first[1]) pts.pop();
    const known =
      row &&
      ((row.rule === 'point' && pts.length === 1) ||
        (row.rule === 'line' && pts.length >= 2) ||
        ((row.rule === 'area' || row.rule === 'axis') && pts.length >= 3));
    if (pts.length === 1 && !known) {
      board.items.push({ id, talc, kind: 'label', text: name || sidc || 'Point', at: first });
    } else {
      const type = known ? row.type : area && pts.length >= 3 ? 'polygon' : 'polyline';
      const props = known
        ? {
            side: number?.sidc[3] === '6' ? 'hostile' : 'friendly',
            status: number?.sidc[6] === '1' ? 'planned' : 'present',
          }
        : undefined;
      board.items.push({ id, talc, kind: 'graphic', name, type, pts, props });
    }
  }
  if (!board.items.length) throw new Error('No supported marks found in this overlay.');
  return board;
}

function kml(root: Element): Mark[] {
  const out: Mark[] = [];
  for (const item of descendants(root, 'Placemark')) {
    const folder = parent(item, 'Folder');
    const layer = folder ? value(folder, 'name') : '';
    const fields = new Map(
      descendants(item, 'Data').map((el) => [attr(el, 'name').toLowerCase(), value(el, 'value')]),
    );
    for (const el of descendants(item, 'SimpleData'))
      fields.set(attr(el, 'name').toLowerCase(), el.textContent?.trim() ?? '');
    for (const list of descendants(item, 'coordinates')) {
      const owner = list.parentElement?.localName;
      if (
        parent(list, 'innerBoundaryIs') ||
        !['Point', 'LineString', 'LinearRing'].includes(owner ?? '')
      )
        continue;
      const pts = points(list.textContent?.trim() ?? '');
      if (!pts.length) continue;
      out.push({
        layer: layer || fields.get('talc') || '',
        name: fields.get('designation') ?? value(item, 'name'),
        pts,
        area: owner === 'LinearRing',
        sidc: fields.get('sidc'),
        higher: fields.get('higher'),
      });
    }
  }
  return out;
}

function gpx(root: Element): Mark[] {
  const out: Mark[] = [];
  const point = (el: Element): LonLat => coordinate(attr(el, 'lon'), attr(el, 'lat'));
  for (const el of descendants(root, 'wpt')) {
    out.push({
      name: value(el, 'name') || value(el, 'desc'),
      layer: 'Waypoints',
      pts: [point(el)],
      sidc: descendants(el, 'sidc')[0]?.textContent?.trim(),
    });
  }
  for (const el of descendants(root, 'rte'))
    out.push({
      layer: 'Routes',
      name: value(el, 'name'),
      pts: descendants(el, 'rtept').map(point),
    });
  for (const el of descendants(root, 'trk')) {
    for (const seg of descendants(el, 'trkseg')) {
      out.push({
        layer: 'Tracks',
        name: value(el, 'name'),
        pts: descendants(seg, 'trkpt').map(point),
      });
    }
  }
  return out;
}

function nvg(root: Element): Mark[] {
  const out: Mark[] = [];
  for (const item of descendants(root, '*')) {
    const tag = item.localName;
    const group = parent(item, 'g');
    const layer = group ? attr(group, 'label') : '';
    const name = attr(item, 'label') || (tag === 'text' ? item.textContent?.trim() : '') || '';
    const sidc = attr(item, 'symbol').split(':').pop();
    if (tag === 'point' || tag === 'text') {
      out.push({
        layer,
        name,
        pts: [coordinate(attr(item, 'x'), attr(item, 'y'))],
        sidc,
        tactical: true,
      });
    } else if (tag === 'circle') {
      const radius = Number(attr(item, 'r'));
      if (!(radius > 0 && radius < 2e7)) throw new Error('Unsupported circle radius.');
      out.push({ layer, name, radius, pts: [coordinate(attr(item, 'cx'), attr(item, 'cy'))] });
    } else if (['polyline', 'polygon', 'arrow', 'corridor', 'multipoint'].includes(tag)) {
      out.push({
        layer,
        name,
        sidc,
        area: tag === 'polygon',
        pts: points(attr(item, 'points')),
        tactical: true,
      });
    }
  }
  return out;
}

function milx(root: Element): Mark[] {
  const out: Mark[] = [];
  const layers = root.localName === 'MilXLayer' ? [root] : descendants(root, 'MilXLayer');
  for (const el of layers) {
    const system = value(el, 'CoordSystemType');
    if (system && system.toUpperCase() !== 'WGS84')
      throw new Error('Export the MilX layer in WGS84 first.');
    for (const graphic of descendants(el, 'MilXGraphic')) {
      if (out.length >= MAX_MARKS) throw new Error(LIMIT_ERROR);
      const data = value(graphic, 'MssStringXML');
      if (!data) continue;
      const symbol = parse(data);
      const attributes = new Map(
        descendants(symbol, 'Attribute').map((a) => [attr(a, 'ID'), a.textContent ?? '']),
      );
      const list = child(graphic, 'PointList');
      if (!list) continue;
      const pts = descendants(list, 'Point').map((p) => coordinate(value(p, 'X'), value(p, 'Y')));
      out.push({
        layer: value(el, 'Name'),
        name: attributes.get('T') ?? '',
        higher: attributes.get('M'),
        pts,
        sidc: attr(symbol, 'ID'),
        tactical: true,
      });
    }
  }
  return out;
}

/** Open a local overlay as a new board. */
export async function readOverlay(file: OpenedFile): Promise<Board> {
  const blob = await file.blob?.();
  if (blob && blob.size > MAX_BYTES) throw new Error(LIMIT_ERROR);
  const bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : await file.bytes();
  const root = parse(overlayText(bytes));
  let name = file.name.replace(/\.[^.]+$/, '');
  let marks: Mark[];
  switch (root.localName) {
    case 'kml':
      name = value(child(root, 'Document') ?? root, 'name') || name;
      marks = kml(root);
      break;
    case 'gpx':
      name = value(child(root, 'metadata') ?? root, 'name') || name;
      marks = gpx(root);
      break;
    case 'nvg':
      marks = nvg(root);
      break;
    case 'MilXLayer':
    case 'MilXDocument_Layer':
      marks = milx(root);
      name = marks[0]?.layer || name;
      break;
    default:
      throw new Error('Choose a KML, KMZ, GPX, NVG or MilX layer file.');
  }
  return importMarks(name, marks, await loadSymbolTable());
}
