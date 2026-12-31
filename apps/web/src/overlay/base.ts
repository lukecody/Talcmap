// A static picture of the base map, for anything that draws a board without MapLibre: the Talc
// Pack viewer, the PNG exporter, the board previews on the home screen. A basemap provider makes
// one (map/basemaps.ts); this file turns it into scene nodes for a projection.

import type { Bounds, LonLat, Point } from '@talcmap/core';
import { box, textWidth, LabelLayout } from './layout.js';
import type { Projection } from './projection.js';
import { viewBounds } from './projection.js';
import type { SceneNode } from './scene.js';
import { colour, esc, num } from './scene.js';

/** A place name or spot height drawn at a constant size on screen. */
export interface BaseLabel {
  /** Where it is. */
  at: LonLat;
  /** The words. */
  text: string;
  /** Text size in pixels. */
  size: number;
  /** Font weight. */
  weight: number;
  /** Text colour. */
  colour: string;
  /** Italic, as for hills and water. */
  italic?: boolean;
  /** Rotation in degrees clockwise. */
  rot?: number;
  /** A dot at the position with the text beside it (a spot height). */
  dot?: boolean;
}

/** The map's own grid: lines with the numbers printed at the edge of the view. */
export interface BaseGrid {
  /** Line colour. */
  colour: string;
  /** Line width in pixels. */
  width: number;
  /** North-south lines, by longitude, with their edge numbers. */
  eastings: { lon: number; label: string }[];
  /** East-west lines, by latitude, with their edge numbers. */
  northings: { lat: number; label: string }[];
}

interface BaseCommon {
  /** The ground the picture covers, as `[west, south, east, north]`. */
  bounds: Bounds;
  /** Colour around the picture. */
  background?: string;
  /** Labels drawn over it at a constant size. */
  labels?: BaseLabel[];
  /** Grid lines drawn over it. */
  grid?: BaseGrid;
  /** Credit line for the map data, when it needs one. */
  attribution?: string;
  /** Closest zoom worth offering on this picture (a raster snapshot blurs beyond it). */
  maxZoom?: number;
}

/** A vector base: SVG markup in its own units, stretched over `bounds`. */
export interface SvgBase extends BaseCommon {
  kind: 'svg';
  /** SVG markup (the contents of an `<svg>`). Use non-scaling strokes so lines stay crisp. */
  svg: string;
  /** The box of `svg` that maps onto `bounds`: `[x, y, width, height]`. */
  viewBox: [number, number, number, number];
}

/** A raster base: a picture stretched over `bounds`. */
export interface ImageBase extends BaseCommon {
  kind: 'image';
  /** The picture, normally a data URL so the pack stays one file. */
  src: string;
  /** Picture width in pixels. */
  width: number;
  /** Picture height in pixels. */
  height: number;
}

/** A static base map. */
export type StaticBase = SvgBase | ImageBase;

const HALO = '#f7f8f7';

function labelMarkup(label: BaseLabel, p: Point, spot?: Point): string {
  const [x, y] = p;
  const fill = colour(label.colour, '#55565c');
  const dot = spot
    ? `<circle cx="${num(spot[0])}" cy="${num(spot[1])}" r="1.8" fill="${fill}"/>`
    : '';
  const rot = label.rot ? ` transform="rotate(${num(label.rot)} ${num(x)} ${num(y)})"` : '';
  return (
    dot +
    `<text x="${num(x)}" y="${num(y)}" font-size="${num(label.size, 2)}" font-weight="${label.weight}" ` +
    `fill="${fill}" text-anchor="middle" stroke="${HALO}" stroke-width="3" ` +
    `paint-order="stroke" stroke-linejoin="round"${label.italic ? ' font-style="italic"' : ''}${rot}>` +
    `${esc(label.text)}</text>`
  );
}

/** Place names share the plan's obstacles in the editor, exports and offline viewer.
 * Never nudge a spot height away from its measured point. */
export function baseLabelNode(
  labels: readonly BaseLabel[],
  projection: Projection,
  layout: LabelLayout,
): SceneNode {
  const metres = projection.metresPerPixel();
  let svg = '';
  for (const label of [...labels].sort(
    (a, b) => Number(!!b.dot) - Number(!!a.dot) || b.size - a.size,
  )) {
    if (layout.mode === 'briefing' && (label.dot || label.size < 13)) continue;
    if (layout.mode === 'balanced' && label.dot && metres > 16) continue;
    const [x, y] = projection.project(label.at);
    const width = textWidth(label.text, label.size) + 5;
    const angle = ((label.rot ?? 0) * Math.PI) / 180;
    const h = label.size + 5;
    if (label.dot) {
      // Keep the summit at its surveyed coordinate. Only the number may
      // change sides, and never let a phase line bisect the digits.
      const point = box(x, y, 4, 4);
      if (!layout.clear(point, false)) continue;
      const dx = width / 2 + 3;
      const number = layout.place([
        box(x + dx, y, width, h),
        box(x - dx, y, width, h),
        box(x, y - h / 2 - 3, width, h),
        box(x, y + h / 2 + 3, width, h),
      ]);
      if (!number) continue;
      layout.reserve(point);
      svg += labelMarkup(
        label,
        [number.left + width / 2, number.top + h / 2 + label.size * 0.35],
        [x, y],
      );
      continue;
    }
    const bw = width * Math.abs(Math.cos(angle)) + h * Math.abs(Math.sin(angle));
    const bh = h * Math.abs(Math.cos(angle)) + width * Math.abs(Math.sin(angle));
    const offsets = [
      [0, 0],
      [0, -h],
      [0, h],
      [-width * 0.35, 0],
      [width * 0.35, 0],
      [-width * 0.35, -h],
      [width * 0.35, -h],
      [-width * 0.35, h],
      [width * 0.35, h],
    ] as const;
    const placed = layout.place(
      offsets.map(([dx, dy]) => box(x + dx, y + dy - label.size * 0.35, bw, bh)),
    );
    if (placed) {
      svg += labelMarkup(label, [placed.left + bw / 2, placed.top + bh / 2 + label.size * 0.35]);
    } else if (label.size >= 13 && projection.width <= 600) {
      // On a phone, retry a town in a tighter space before dropping it.
      const small = { ...label, size: 11.5 };
      const width = textWidth(small.text, small.size) + 3;
      const height = small.size + 3;
      const slots = [0, -10, 10, -20, 20].flatMap((dy) =>
        [0, -12, 12, -22, 22].map((dx) => box(x + dx, y + dy - 4, width, height)),
      );
      const gap = layout.place(slots);
      if (gap) svg += labelMarkup(small, [gap.left + width / 2, gap.top + height / 2 + 4]);
    }
  }
  return { key: 'base-labels', svg };
}

/**
 * The base map as scene nodes for a projection: the picture (one node whose markup never changes,
 * so a live view only updates its transform), then the grid, then the labels.
 */
export function baseNodes(
  base: StaticBase,
  projection: Projection,
  includeLabels = true,
): SceneNode[] {
  const [west, south, east, north] = base.bounds;
  const tl = projection.project([west, north]);
  const br = projection.project([east, south]);
  const nodes: SceneNode[] = [];
  if (base.kind === 'svg') {
    const [vx, vy, vw, vh] = base.viewBox;
    const sx = (br[0] - tl[0]) / vw;
    const sy = (br[1] - tl[1]) / vh;
    nodes.push({
      key: 'base',
      svg: base.svg,
      transform: `matrix(${sx} 0 0 ${sy} ${tl[0] - vx * sx} ${tl[1] - vy * sy})`,
    });
  } else {
    nodes.push({
      key: 'base',
      svg: `<image href="${esc(base.src)}" width="${base.width}" height="${base.height}" preserveAspectRatio="none"/>`,
      transform: `matrix(${(br[0] - tl[0]) / base.width} 0 0 ${(br[1] - tl[1]) / base.height} ${tl[0]} ${tl[1]})`,
    });
  }
  if (base.grid) {
    let d = '';
    for (const line of base.grid.eastings) {
      const a = projection.project([line.lon, north]);
      const b = projection.project([line.lon, south]);
      d += `M${num(a[0])} ${num(a[1])}L${num(b[0])} ${num(b[1])}`;
    }
    for (const line of base.grid.northings) {
      const a = projection.project([west, line.lat]);
      const b = projection.project([east, line.lat]);
      d += `M${num(a[0])} ${num(a[1])}L${num(b[0])} ${num(b[1])}`;
    }
    nodes.push({
      key: 'base-grid',
      svg: `<path d="${d}" fill="none" stroke="${colour(base.grid.colour, '#b9c8e2')}" stroke-width="${num(base.grid.width, 2)}"/>`,
    });
  }
  if (includeLabels && base.labels?.length)
    nodes.push(baseLabelNode(base.labels, projection, new LabelLayout()));
  return nodes;
}

/** A grid number at the edge of the view. */
export interface EdgeLabel {
  /** Distance along the edge in pixels: from the left for eastings, from the top for northings. */
  at: number;
  /** The number. */
  label: string;
}

/** The grid numbers to print along the top and left edges of a view. */
export function edgeLabels(
  grid: BaseGrid,
  bounds: Bounds,
  projection: Projection,
): { top: EdgeLabel[]; left: EdgeLabel[] } {
  const view = viewBounds(projection);
  const lat = Math.min(bounds[3], Math.max(bounds[1], projection.centre[1]));
  const lon = Math.min(bounds[2], Math.max(bounds[0], projection.centre[0]));
  const top: EdgeLabel[] = [];
  const left: EdgeLabel[] = [];
  for (const line of grid.eastings) {
    if (line.lon < view[0] || line.lon > view[2]) continue;
    top.push({ at: projection.project([line.lon, lat])[0], label: line.label });
  }
  for (const line of grid.northings) {
    if (line.lat < view[1] || line.lat > view[3]) continue;
    left.push({ at: projection.project([lon, line.lat])[1], label: line.label });
  }
  return { top, left };
}
