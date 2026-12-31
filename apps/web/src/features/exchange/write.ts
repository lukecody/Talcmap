// The geographic formats export what is drawn. MilX needs the actual control points instead.
import {
  boardToGeoJSON,
  derivePoints,
  isLetterSidc,
  loadSymbolTable,
  localPlane,
  numberToLetterSidc,
  tacticalGraphic,
} from '@talcmap/core';
import type { GeoJsonFeature, LonLat, SymbolTable } from '@talcmap/core';
import { strToU8, zipSync } from 'fflate';
import type { ExportContext } from '../../io/registry.js';
import { canvasBlob, svgImage } from '../../io/raster.js';
import { esc } from '../../overlay/index.js';
import type { Format } from './index.js';

const HEADER = '<?xml version="1.0" encoding="UTF-8"?>';
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const xml = (value: string): string =>
  esc(
    Array.from(value)
      .filter((c) => c >= ' ' || '\t\n\r'.includes(c))
      .join(''),
  );
const coords = (line: number[][]): string => line.map((p) => p.join(',')).join(' ');

function title({ properties: p }: GeoJsonFeature): string {
  return (
    text(p['designation']) ||
    text(p['text']) ||
    text(p['label']) ||
    text(p['title']) ||
    text(p['name']) ||
    'Mark'
  );
}

function paths({ geometry: g }: GeoJsonFeature): number[][][] {
  if (g.type === 'Point') return [[g.coordinates]];
  return g.type === 'LineString' ? [g.coordinates] : g.coordinates;
}

function code(feature: GeoJsonFeature, table: SymbolTable): string {
  const p = feature.properties;
  const sidc = text(p['sidc']);
  if (isLetterSidc(sidc)) return sidc.toUpperCase().replaceAll('*', '-');
  return text(p['sidcLetter']) || numberToLetterSidc(sidc, table)?.sidc || '';
}

function group(features: GeoJsonFeature[]): Map<string, GeoJsonFeature[]> {
  const groups = new Map<string, GeoJsonFeature[]>();
  for (const f of features) {
    const name = text(f.properties['talc']) || 'Marks';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(f);
  }
  return groups;
}

// KML colours are alpha, blue, green, red. A light wash keeps the underlying map legible.
function shapeStyle(f: GeoJsonFeature): string {
  if (f.geometry.type === 'Point') return '';
  const own = text(f.properties['colour']);
  const rgb = /^#[0-9a-f]{6}$/i.test(own)
    ? own
    : f.properties['side'] === 'hostile'
      ? '#c8372d'
      : '#101012';
  const bgr = rgb.slice(5) + rgb.slice(3, 5) + rgb.slice(1, 3);
  return `<Style><LineStyle><color>ff${bgr}</color><width>2</width></LineStyle><PolyStyle><color>26${bgr}</color></PolyStyle></Style>`;
}

function placemark(f: GeoJsonFeature, style: string): string {
  const p = f.properties;
  const parts = paths(f).map((line) => {
    const pts = '<coordinates>' + coords(line) + '</coordinates>';
    if (f.geometry.type === 'Point') return '<Point>' + pts + '</Point>';
    if (f.geometry.type === 'Polygon')
      return (
        '<Polygon><outerBoundaryIs><LinearRing>' + pts + '</LinearRing></outerBoundaryIs></Polygon>'
      );
    return '<LineString><tessellate>1</tessellate>' + pts + '</LineString>';
  });
  const details = ['sidc', 'designation', 'higher', 'kind', 'talc']
    .filter((key) => typeof p[key] === 'string')
    .map((key) => `<Data name="${key}"><value>${xml(text(p[key]))}</value></Data>`)
    .join('');
  const shape =
    parts.length === 1 ? parts[0] : '<MultiGeometry>' + parts.join('') + '</MultiGeometry>';
  return `<Placemark><name>${xml(title(f))}</name>${style}<ExtendedData>${details}</ExtendedData>${shape}</Placemark>`;
}

async function kml(
  ctx: ExportContext,
  features: GeoJsonFeature[],
  archive: boolean,
): Promise<string | Blob> {
  const files: Record<string, Uint8Array> = {};
  const icons = new Map<string, string>();
  const folders: string[] = [];
  for (const [name, items] of group(features)) {
    const marks: string[] = [];
    for (const f of items) {
      const p = f.properties;
      const sidc = text(p['sidc']);
      let style = shapeStyle(f);
      if (archive && p['kind'] === 'unit' && sidc) {
        if (!icons.has(sidc)) {
          const image = ctx.symbols({ sidc, designation: '', higher: '' });
          const canvas = document.createElement('canvas');
          const g = canvas.getContext('2d');
          if (!g) throw new Error('Cannot draw unit icons.');
          canvas.width = canvas.height = 96;
          const scale = 96 / Math.max(image.width, image.height);
          const x = (96 - image.width * scale) / 2,
            y = (96 - image.height * scale) / 2;
          g.drawImage(await svgImage(image.svg), x, y, image.width * scale, image.height * scale);
          const file = `icons/${icons.size}.png`;
          files[file] = new Uint8Array(await (await canvasBlob(canvas)).arrayBuffer());
          icons.set(
            sidc,
            `<Style><IconStyle><Icon><href>${file}</href></Icon><hotSpot x="${(x + image.ax * scale) / 96}" y="${1 - (y + image.ay * scale) / 96}" xunits="fraction" yunits="fraction"/></IconStyle></Style>`,
          );
        }
        style = icons.get(sidc)!;
      }
      marks.push(placemark(f, style));
    }
    folders.push(`<Folder><name>${xml(name)}</name>${marks.join('')}</Folder>`);
  }
  const content = `${HEADER}<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(ctx.board.title)}</name>${folders.join('')}</Document></kml>`;
  if (!archive) return content;
  return new Blob([zipSync({ 'doc.kml': strToU8(content), ...files })], {
    type: 'application/vnd.google-earth.kmz',
  });
}

// GPX permits decimals but not exponential notation, and excludes +180 longitude.
function gpxPosition(lat: number, lon: number): string {
  function decimal(n: number): string {
    return n.toFixed(7).replace(/\.?0+$/, '');
  }
  return `lat="${decimal(lat)}" lon="${decimal(lon === 180 ? -180 : lon)}"`;
}

function gpx(name: string, features: GeoJsonFeature[]): string {
  const points: string[] = [],
    tracks: string[] = [];
  for (const f of features) {
    const label = `<name>${xml(title(f))}</name>`;
    if (f.geometry.type === 'Point') {
      const [lon, lat] = f.geometry.coordinates;
      const sidc = text(f.properties['sidc']);
      const extension = sidc ? `<extensions><tm:sidc>${xml(sidc)}</tm:sidc></extensions>` : '';
      points.push(`<wpt ${gpxPosition(lat!, lon!)}>${label}${extension}</wpt>`);
    } else {
      const segments = paths(f).map(
        (line) =>
          '<trkseg>' +
          line.map(([lon, lat]) => `<trkpt ${gpxPosition(lat!, lon!)}/>`).join('') +
          '</trkseg>',
      );
      tracks.push(`<trk>${label}${segments.join('')}</trk>`);
    }
  }
  return `${HEADER}<gpx version="1.1" creator="Talcmap" xmlns="http://www.topografix.com/GPX/1/1" xmlns:tm="https://talcmap.com/gpx/1"><metadata><name>${xml(name)}</name></metadata>${points.join('')}${tracks.join('')}</gpx>`;
}

function nvg(features: GeoJsonFeature[], table: SymbolTable): string {
  let id = 0;
  const groups = Array.from(group(features), ([name, items]) => {
    const children = items.map((f) => {
      const sidc = code(f, table);
      const symbol = sidc && f.properties['kind'] === 'unit' ? ` symbol="2525c:${xml(sidc)}"` : '';
      return paths(f)
        .map((line) => {
          const common = `uri="urn:talcmap:mark:${++id}" label="${xml(title(f))}"`;
          if (f.geometry.type === 'Point')
            return `<point ${common} x="${line[0]![0]}" y="${line[0]![1]}"${symbol}/>`;
          const area = f.geometry.type === 'Polygon';
          return `<${area ? 'polygon' : 'polyline'} ${common} points="${coords(area ? line.slice(0, -1) : line)}"/>`;
        })
        .join('');
    });
    return `<g label="${xml(name)}">${children.join('')}</g>`;
  });
  return `${HEADER}<nvg xmlns="https://tide.act.nato.int/schemas/2012/10/nvg" version="2.0.0">${groups.join('')}</nvg>`;
}

// MilX axes start at the tip and end with the width handle. Talcmap draws tail to tip.
function milxGraphic(f: GeoJsonFeature, table: SymbolTable): string {
  const p = f.properties;
  const sidc = code(f, table);
  if (!sidc) return '';
  const row = tacticalGraphic(text(p['type']));
  let points = paths(f)[0]!.slice();
  let name = text(p['designation']);
  if (p['kind'] === 'graphic') {
    if (!row || !sidc.startsWith('G')) return '';
    if (row.rule === 'area') {
      points.pop();
      name = text(p['name']);
    } else if (row.type === 'axis' || row.rule === 'axis') {
      if (row.type === 'axis') {
        const plane = localPlane(points[0] as LonLat);
        const placed = points.map((pt) => plane.to(pt as LonLat));
        points = derivePoints(tacticalGraphic('axis-supporting')!, placed).map(plane.from);
      }
      if (points.length < 3) return '';
      const width = points.pop()!;
      points.reverse().push(width);
    } else if (row.rule === 'point') name = text(p['name']);
    else if (row.rule !== 'line') return '';
  }
  const attribute = name
    ? `<Attribute ID="T">${xml(Array.from(name).slice(0, 15).join(''))}</Attribute>`
    : '';
  const higher = text(p['higher']);
  const formation = higher
    ? `<Attribute ID="M">${xml(Array.from(higher).slice(0, 15).join(''))}</Attribute>`
    : '';
  const symbol = `<Symbol ID="${xml(sidc)}">${formation}${attribute}</Symbol>`;
  const list = points.map(([x, y]) => `<Point><X>${x}</X><Y>${y}</Y></Point>`).join('');
  return `<MilXGraphic><MssStringXML>${xml(symbol)}</MssStringXML><PointList>${list}</PointList></MilXGraphic>`;
}

/** Write one snapshot, excluding hidden layers and notes. */
export async function writeOverlay(
  ctx: ExportContext,
  format: Format,
): Promise<{ data: string | Blob; omitted: number }> {
  const { features } = boardToGeoJSON(ctx.board, {
    phase: ctx.phaseId,
    visibleOnly: true,
    geometry: format === 'milx' ? 'control' : 'drawn',
    metresPerPixel: ctx.projection?.metresPerPixel(),
  });
  if (!features.length) throw new Error('No marks are visible in this phase.');
  if (format === 'gpx') return { data: gpx(ctx.board.title, features), omitted: 0 };
  if (format === 'kml' || format === 'kmz')
    return { data: await kml(ctx, features, format === 'kmz'), omitted: 0 };
  const table = await loadSymbolTable();
  if (format === 'nvg') return { data: nvg(features, table), omitted: 0 };
  const graphics = features.map((f) => milxGraphic(f, table)).filter(Boolean);
  if (!graphics.length) throw new Error('None of the visible marks have supported MilX codes.');
  const content = `${HEADER}<MilXDocument_Layer xmlns="http://gs-soft.com/MilX/V3.1"><MssLibraryVersionTag>2025.02.20</MssLibraryVersionTag><MilXLayer><Name>${xml(ctx.board.title)}</Name><LayerType>Normal</LayerType><GraphicList>${graphics.join('')}</GraphicList><CoordSystemType>WGS84</CoordSystemType><ViewScale>0.1</ViewScale><SymbolSize>1</SymbolSize></MilXLayer></MilXDocument_Layer>`;
  return {
    data: new Blob([zipSync({ 'Layer.milxly': strToU8(content) })], { type: 'application/zip' }),
    omitted: features.length - graphics.length,
  };
}
