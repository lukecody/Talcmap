// The tactical graphics library on the overlay: every type in core's catalogue, drawn from core's
// generators. Pure; shared with the Talc Pack viewer and the picture export.
//
// The five original types (phase line, start line, boundary, axis, objective) keep the renderers
// in features/control-measures, so old boards look exactly as they did.

import type {
  GeneratedGraphic,
  GraphicItem,
  LonLat,
  Point,
  Shape,
  TacticalGraphic,
} from '@talcmap/core';
import {
  BUILT_IN_GRAPHIC_TYPES,
  DRAW_RULES,
  RING_KEYS,
  TACTICAL_GRAPHICS,
  derivePoints,
  destination,
  distance,
  generateGraphic,
  graphicSymbol,
  initialBearing,
  localPlane,
  ringRadii,
  roundLonLat,
  sectorOf,
  sectorSweep,
  settlePoints,
  spline,
  svgPath,
  tacticalShape,
  tacticalTypeDef,
} from '@talcmap/core';
import type {
  GraphicContext,
  GraphicDef,
  Handle,
  HandleMove,
  InspectorField,
  Projection,
  RenderContext,
  ResolvedStyle,
} from '../../overlay/index.js';
import {
  ACCENT,
  colour,
  defaultHandles,
  distToPolyline,
  num,
  pointInPolygon,
  registerGraphic,
  textAt,
} from '../../overlay/index.js';
import { SIDE_FIELDS } from '../control-measures/render.js';

/** Plane units in one screen pixel for screen-sized marks: a little smaller on a phone. */
function markScale(ctx: Pick<RenderContext, 'scale'>): number {
  return Math.max(0.8, ctx.scale);
}

const DASH = [8, 5];

/** SVG markup for a generated shape in a style. `k` is the mark scale it was generated at. */
export function shapeMarkup(shape: Shape, style: ResolvedStyle, k = 1): string {
  const ink = colour(style.colour, '#101012');
  let out = '';
  for (const p of shape.paths) {
    if (p.d.length < 2) continue;
    const dashed = p.dash === true || (style.dash !== null && !p.firm);
    const dash = dashed
      ? ` stroke-dasharray="${(style.dash ?? DASH).map((n) => num(n * k, 2)).join(' ')}"`
      : ' stroke-linecap="round"';
    const tint = p.fill === 'tint';
    const fill =
      p.fill === 'solid' ? ink : tint ? (style.fill ? colour(style.fill, ink) : ink) : 'none';
    const wash = tint && !style.fill ? ' fill-opacity=".05"' : '';
    const width = p.hair ? Math.max(0.8, style.width * 0.5) : style.width;
    out += `<path d="${svgPath(p.d, p.closed === true, 1)}" fill="${fill}"${wash} stroke="${ink}" stroke-width="${num(width, 2)}"${dash} stroke-linejoin="round"/>`;
  }
  const text = Math.max(0.86, k);
  for (const l of shape.labels) {
    out += textAt(l.at[0], l.at[1], l.text, {
      size: l.size ?? 11.5,
      weight: l.weight ?? 600,
      fill: ink,
      scale: text,
      ...(l.rot ? { rot: l.rot } : {}),
    });
  }
  return out;
}

/** Distance from a point to a shape, or null when it is further than `tolerance`. */
export function hitShape(shape: Shape, point: Readonly<Point>, tolerance: number): number | null {
  let best: number | null = null;
  for (const p of shape.paths) {
    if (!p.d.length) continue;
    const closed = p.closed === true;
    const inside = closed && p.fill !== undefined && p.d.length > 2 && pointInPolygon(point, p.d);
    const d = inside ? 0 : distToPolyline(point, p.d, closed);
    if (d <= tolerance && (best === null || d < best)) best = d;
  }
  return best;
}

function outlineMarkup(paths: readonly { d: Point[]; closed?: boolean }[]): string {
  const d = paths
    .filter((p) => p.d.length > 1)
    .map((p) => svgPath(p.d, p.closed === true, 1))
    .join('');
  return d
    ? `<path d="${d}" fill="none" stroke="${ACCENT}" stroke-width="1.5" stroke-dasharray="4 3"/>`
    : '';
}

// A graphic's shape is asked for several times a frame (draw, pick, highlight) and on every
// pointer move. Items are never changed in place, so the item itself is a safe cache key.
const shapes = new WeakMap<GraphicItem, { projection: Projection; k: number; shape: Shape }>();

function shapeOf(graphic: GraphicItem, pts: Point[], ctx: RenderContext): Shape {
  const k = markScale(ctx);
  const hit = shapes.get(graphic);
  if (hit && hit.projection === ctx.projection && hit.k === k) return hit.shape;
  const shape = tacticalShape(graphic, pts, k) ?? { paths: [], labels: [] };
  shapes.set(graphic, { projection: ctx.projection, k, shape });
  return shape;
}

const NAME: InspectorField = {
  kind: 'text',
  key: 'name',
  label: 'Name',
  maxLength: 24,
  upper: true,
};

const near = (a: Readonly<Point>, b: Readonly<Point>): boolean =>
  Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

/**
 * A graphic with one handle dragged, for types drawn by a flat generator. The points that depend
 * on the one moved follow it, as the type's draw rule says.
 */
export function reshapeByRule(
  row: TacticalGraphic,
  graphic: GraphicItem,
  move: HandleMove,
): GraphicItem {
  const origin = graphic.pts[0];
  if (!origin) return graphic;
  const plane = localPlane(origin);
  let base = graphic.pts.map((p) => plane.to(p));
  let kept: (LonLat | null)[] = graphic.pts.map((p) => p);
  const { index } = move;
  if (move.kind === 'midpoint') {
    // Pulling out a new point: first put one in the middle of the gap, then move it.
    const a = base[index - 1];
    const b = base[index % base.length];
    if (!a || !b) return graphic;
    const m: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const before = base;
    base = [...before.slice(0, index), m, ...before.slice(index)];
    kept = [...kept.slice(0, index), null, ...kept.slice(index)];
    if (row.rule === 'axis') {
      const settled = settlePoints(row, before, base, -1);
      base = settled;
    }
  }
  const target = plane.to(move.to);
  const next = base.map((p, i) => (i === index ? target : p));
  const settled = settlePoints(row, base, next, index);
  const pts = settled.map((p, i) => {
    if (i === index && near(p, target)) return roundLonLat(move.to);
    const was = kept[i];
    if (was && near(p, plane.to(was))) return was;
    return roundLonLat(plane.from(p));
  });
  return { ...graphic, pts };
}

/** A graphic with one control point removed, or null when its draw rule needs every point. */
export function removeByRule(
  row: TacticalGraphic,
  graphic: GraphicItem,
  index: number,
): GraphicItem | null {
  const spec = DRAW_RULES[row.rule];
  const count = graphic.pts.length;
  if (!spec.open || count <= spec.points || index >= count - (spec.trailing ?? 0)) return null;
  const origin = graphic.pts[index === 0 ? 1 : 0]!;
  const plane = localPlane(origin);
  const before = graphic.pts.map((p) => plane.to(p));
  const after = before.filter((_, i) => i !== index);
  const settled = settlePoints(row, before, after, -1);
  const left = graphic.pts.filter((_, i) => i !== index);
  return {
    ...graphic,
    pts: settled.map((p, i) => (near(p, after[i]!) ? left[i]! : roundLonLat(plane.from(p)))),
  };
}

function handlesFor(row: TacticalGraphic, pts: readonly Point[]): Handle[] {
  const spec = DRAW_RULES[row.rule];
  if (!spec.open) return pts.map((at, index) => ({ at: [at[0], at[1]], index, kind: 'vertex' }));
  const trailing = spec.trailing ?? 0;
  if (!trailing) return defaultHandles(pts, spec.closed === true);
  const line = pts.slice(0, pts.length - trailing);
  const rest: Handle[] = pts
    .slice(pts.length - trailing)
    .map((at, i) => ({ at: [at[0], at[1]], index: line.length + i, kind: 'vertex' }));
  return [...defaultHandles(line, false), ...rest];
}

function draftShape(row: TacticalGraphic, pts: Point[], ctx: RenderContext): string {
  const spec = DRAW_RULES[row.rule];
  const derived = derivePoints(row, pts);
  if (derived.length < Math.min(spec.points, 2)) return '';
  const shape = tacticalShape({ type: row.type, name: '' }, derived, markScale(ctx));
  if (!shape) return '';
  let out = '';
  for (const p of shape.paths) {
    if (p.d.length < 2) continue;
    out += `<path d="${svgPath(p.d, p.closed === true, 1)}" fill="${p.fill ? 'rgba(47,98,217,.08)' : 'none'}" stroke="${ACCENT}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
  }
  return out;
}

function controlLine(row: TacticalGraphic, pts: Point[]): Point[] {
  const spec = DRAW_RULES[row.rule];
  const line = pts.slice(0, pts.length - (spec.trailing ?? 0));
  if (row.options?.smooth && spec.closed && line.length > 2) return spline(line, true, 8);
  if (row.rule === 'axis' && line.length > 2) return spline(line, false, 10);
  return line;
}

function shapeDef(row: TacticalGraphic): GraphicDef {
  const spec = DRAW_RULES[row.rule];
  return {
    ...tacticalTypeDef(row),
    icon: `g:${row.type}`,
    z: spec.closed ? 0 : row.rule === 'line' ? 10 : 20,
    render: (graphic, pts, ctx) =>
      shapeMarkup(shapeOf(graphic, pts, ctx), ctx.style, markScale(ctx)),
    outline: (_graphic, pts) => controlLine(row, pts),
    outlineClosed: spec.closed === true,
    hitTest: (graphic, pts, point, tolerance, ctx) =>
      hitShape(shapeOf(graphic, pts, ctx), point, tolerance),
    highlight: (graphic, pts, ctx) => outlineMarkup(shapeOf(graphic, pts, ctx).paths),
    handles: (_graphic, pts) => handlesFor(row, pts),
    reshape: (graphic, move) => reshapeByRule(row, graphic, move),
    removeHandle: (graphic, index) => removeByRule(row, graphic, index),
    draft: (pts, ctx) => draftShape(row, pts, ctx),
    fields: [NAME, ...SIDE_FIELDS],
  };
}

// ---------- point symbols ----------

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function symbolBox(graphic: GraphicItem, pts: Point[], ctx: RenderContext): Box | null {
  const subject = graphicSymbol(graphic);
  const at = pts[0];
  if (!subject || !at) return null;
  const image = ctx.symbols(subject);
  const s = ctx.scale;
  return {
    x: at[0] - image.ax * s,
    y: at[1] - image.ay * s,
    w: image.width * s,
    h: image.height * s,
  };
}

function symbolAt(
  row: TacticalGraphic,
  graphic: Pick<GraphicItem, 'type' | 'name' | 'props'>,
  at: Readonly<Point>,
  ctx: RenderContext,
): string {
  const subject = graphicSymbol(graphic);
  if (!subject) return '';
  const image = ctx.symbols(subject);
  const s = ctx.scale;
  let out = `<g transform="translate(${num(at[0])} ${num(at[1])}) scale(${num(s, 3)}) translate(${num(-image.ax, 2)} ${num(-image.ay, 2)})">${image.svg}</g>`;
  if (row.named && graphic.name) {
    // The symbol itself has nowhere for a name, so it is written beside it.
    out += textAt(
      at[0] + (image.width - image.ax) * s + 6 + graphic.name.length * 3.2,
      at[1] - (image.ay - image.height / 2) * s,
      graphic.name,
      { size: 11.5 },
    );
  }
  return out;
}

function pointDef(row: TacticalGraphic): GraphicDef {
  return {
    ...tacticalTypeDef(row),
    icon: 'g:point',
    z: 44,
    render: (graphic, pts, ctx) => (pts[0] ? symbolAt(row, graphic, pts[0], ctx) : ''),
    outline: (_graphic, pts) => pts,
    hitTest(graphic, pts, point, tolerance, ctx) {
      const box = symbolBox(graphic, pts, ctx);
      if (!box) return null;
      const pad = tolerance / 2;
      const inside =
        point[0] >= box.x - pad &&
        point[0] <= box.x + box.w + pad &&
        point[1] >= box.y - pad &&
        point[1] <= box.y + box.h + pad;
      return inside
        ? Math.hypot(point[0] - (box.x + box.w / 2), point[1] - (box.y + box.h / 2))
        : null;
    },
    highlight(graphic, pts, ctx) {
      const box = symbolBox(graphic, pts, ctx);
      if (!box) return '';
      return `<rect x="${num(box.x - 4)}" y="${num(box.y - 4)}" width="${num(box.w + 8)}" height="${num(box.h + 8)}" rx="7" fill="rgba(47,98,217,.1)" stroke="${ACCENT}" stroke-width="1.6"/>`;
    },
    handles: () => [],
    reshape: (graphic) => graphic,
    removeHandle: () => null,
    draft: (pts, ctx) => {
      const at = pts[pts.length - 1];
      return at
        ? `<g opacity=".6">${symbolAt(row, { type: row.type, name: '' }, at, ctx)}</g>`
        : '';
    },
    fields: [NAME, SIDE_FIELDS[0]!, SIDE_FIELDS[1]!],
  };
}

// ---------- range rings and arcs (true to scale) ----------

interface Projected {
  paths: { d: Point[]; closed: boolean; fill?: 'solid' | 'tint' }[];
  labels: { at: Point; text: string; rot?: number }[];
}

const projectedCache = new WeakMap<GraphicItem, { projection: Projection; drawn: Projected }>();

function projectGenerated(generated: GeneratedGraphic | null, projection: Projection): Projected {
  if (!generated) return { paths: [], labels: [] };
  return {
    paths: generated.paths.map((p) => ({
      d: p.pts.map((q) => projection.project(q)),
      closed: p.closed,
      ...(p.fill ? { fill: p.fill } : {}),
    })),
    labels: generated.labels.map((l) => ({
      at: projection.project(l.at),
      text: l.text,
      ...(l.rot ? { rot: l.rot } : {}),
    })),
  };
}

function rangeDrawn(graphic: GraphicItem, ctx: RenderContext): Projected {
  const hit = projectedCache.get(graphic);
  if (hit && hit.projection === ctx.projection) return hit.drawn;
  const drawn = projectGenerated(generateGraphic(graphic), ctx.projection);
  const centre = graphic.pts[0];
  if (centre) {
    // A small cross on the centre, so there is something to see and to pick up there.
    const [x, y] = ctx.projection.project(centre);
    drawn.paths.push(
      {
        d: [
          [x - 5, y],
          [x + 5, y],
        ],
        closed: false,
      },
      {
        d: [
          [x, y - 5],
          [x, y + 5],
        ],
        closed: false,
      },
    );
  }
  projectedCache.set(graphic, { projection: ctx.projection, drawn });
  return drawn;
}

function rangeMarkup(drawn: Projected, style: ResolvedStyle): string {
  const shape: Shape = {
    paths: drawn.paths.map((p) => ({
      d: p.d,
      closed: p.closed,
      ...(p.fill ? { fill: p.fill } : {}),
    })),
    labels: drawn.labels.map((l) => ({ at: l.at, text: l.text, ...(l.rot ? { rot: l.rot } : {}) })),
  };
  return shapeMarkup(shape, style, 1);
}

function rangeHit(drawn: Projected, point: Readonly<Point>, tolerance: number): number | null {
  let best: number | null = null;
  for (const p of drawn.paths) {
    const d = distToPolyline(point, p.d, p.closed);
    if (d <= tolerance && (best === null || d < best)) best = d;
  }
  return best;
}

/** Smallest ring or range a handle can be dragged to, in metres. */
const LEAST_RANGE = 10;

function ringDef(row: TacticalGraphic): GraphicDef {
  const ringKeys = (graphic: GraphicItem): (typeof RING_KEYS)[number][] =>
    RING_KEYS.filter((key) => {
      const v = graphic.props?.[key];
      return typeof v === 'number' && v > 0;
    });
  return {
    ...tacticalTypeDef(row),
    icon: `g:${row.type}`,
    z: 6,
    render: (graphic, _pts, ctx: GraphicContext) =>
      rangeMarkup(rangeDrawn(graphic, ctx), ctx.style),
    outline: (_graphic, pts) => pts,
    hitTest: (graphic, _pts, point, tolerance, ctx) =>
      rangeHit(rangeDrawn(graphic, ctx), point, tolerance),
    highlight: (graphic, _pts, ctx) => outlineMarkup(rangeDrawn(graphic, ctx).paths),
    handles(graphic, _pts, ctx) {
      const centre = graphic.pts[0];
      if (!centre) return [];
      const handles: Handle[] = ringKeys(graphic).map((key) => ({
        at: ctx.projection.project(destination(centre, 90, graphic.props![key] as number)),
        index: 1 + RING_KEYS.indexOf(key),
        kind: 'vertex',
      }));
      // A small dot beyond the outermost ring pulls out another, while there is room for one.
      const free = RING_KEYS.findIndex((key) => !ringKeys(graphic).includes(key));
      const outer = Math.max(0, ...ringRadii(graphic.props));
      if (free >= 0 && outer > 0) {
        handles.push({
          at: ctx.projection.project(destination(centre, 90, outer * 1.3)),
          index: 1 + free,
          kind: 'midpoint',
        });
      }
      return handles;
    },
    reshape(graphic, move) {
      const centre = graphic.pts[0];
      const key = RING_KEYS[move.index - 1];
      if (!centre || !key) return graphic;
      const radius = Math.max(LEAST_RANGE, Math.round(distance(centre, move.to)));
      return { ...graphic, props: { ...graphic.props, [key]: radius } };
    },
    removeHandle(graphic, index) {
      const key = RING_KEYS[index - 1];
      if (!key || ringKeys(graphic).length < 2) return null;
      const { [key]: _gone, ...props } = graphic.props ?? {};
      return { ...graphic, props };
    },
    draft(pts, ctx) {
      const at = pts[pts.length - 1];
      if (!at) return '';
      const ghost: GraphicItem = {
        id: '',
        kind: 'graphic',
        talc: '',
        type: row.type,
        name: '',
        pts: [ctx.projection.unproject(at)],
        props: draftProps.ring,
      };
      return outlineMarkup(projectGenerated(generateGraphic(ghost), ctx.projection).paths);
    },
    fields: [
      NAME,
      ...RING_KEYS.slice(0, 3).map((key, i): InspectorField => ({
        kind: 'number',
        key: `props.${key}`,
        label: i === 0 ? 'Ring 1 (metres)' : `Ring ${i + 1} (metres, 0 for none)`,
        min: 0,
        max: 500000,
        step: 50,
      })),
      ...SIDE_FIELDS,
    ],
  };
}

/** What a new range ring starts with, set by the drawing tool from the chosen preset. */
export const draftProps: { ring: Record<string, unknown> } = { ring: { r1: 1000 } };

function sectorDef(row: TacticalGraphic): GraphicDef {
  return {
    ...tacticalTypeDef(row),
    icon: `g:${row.type}`,
    z: 6,
    render: (graphic, _pts, ctx: GraphicContext) =>
      rangeMarkup(rangeDrawn(graphic, ctx), ctx.style),
    outline: (_graphic, pts) => pts,
    hitTest: (graphic, _pts, point, tolerance, ctx) =>
      rangeHit(rangeDrawn(graphic, ctx), point, tolerance),
    highlight: (graphic, _pts, ctx) => outlineMarkup(rangeDrawn(graphic, ctx).paths),
    handles(graphic, pts, ctx) {
      const centre = graphic.pts[0];
      const sector = sectorOf(graphic.pts, graphic.props);
      if (!centre || !sector || !pts[1] || !pts[2]) return [];
      const middle = sector.left + sectorSweep(sector) / 2;
      return [
        { at: pts[1], index: 1, kind: 'vertex' },
        { at: pts[2], index: 2, kind: 'vertex' },
        // The nearest range: a small dot until it has been pulled out from the weapon.
        {
          at: ctx.projection.project(
            destination(centre, middle, sector.min > 0 ? sector.min : sector.max * 0.14),
          ),
          index: 3,
          kind: sector.min > 0 ? 'vertex' : 'midpoint',
        },
      ];
    },
    reshape(graphic, move) {
      const [centre, left, right] = graphic.pts;
      if (!centre || !left || !right) return graphic;
      const reach = Math.max(LEAST_RANGE, distance(centre, move.to));
      if (move.index === 1) {
        // Both limits reach the same range, so the right one follows the left one out and in.
        return {
          ...graphic,
          pts: [
            centre,
            roundLonLat(move.to),
            roundLonLat(destination(centre, initialBearing(centre, right), reach)),
          ],
        };
      }
      if (move.index === 2) {
        const max = distance(centre, left);
        return {
          ...graphic,
          pts: [
            centre,
            left,
            roundLonLat(destination(centre, initialBearing(centre, move.to), max)),
          ],
        };
      }
      const max = distance(centre, left);
      const min = reach < max * 0.04 ? 0 : Math.round(Math.min(reach, max * 0.95));
      return { ...graphic, props: { ...graphic.props, min } };
    },
    removeHandle(graphic, index) {
      if (index !== 3 || !graphic.props?.['min']) return null;
      return { ...graphic, props: { ...graphic.props, min: 0 } };
    },
    draft(pts, ctx) {
      if (pts.length < 2) return '';
      const lonLat = derivePoints(row, pts).map((p) => ctx.projection.unproject(p));
      const [centre, left, right] = lonLat;
      if (!centre || !left || !right) return '';
      const ghost: GraphicItem = {
        id: '',
        kind: 'graphic',
        talc: '',
        type: row.type,
        name: '',
        pts: [
          centre,
          left,
          destination(centre, initialBearing(centre, right), distance(centre, left)),
        ],
      };
      return outlineMarkup(projectGenerated(generateGraphic(ghost), ctx.projection).paths);
    },
    fields: [NAME, ...SIDE_FIELDS],
  };
}

// ---------- registration ----------

const builtIn = new Set(BUILT_IN_GRAPHIC_TYPES.map((def) => def.type));

for (const row of TACTICAL_GRAPHICS) {
  if (builtIn.has(row.type)) continue;
  if (row.rule === 'point') registerGraphic(pointDef(row));
  else if (row.rule === 'ring') registerGraphic(ringDef(row));
  else if (row.rule === 'sector') registerGraphic(sectorDef(row));
  else registerGraphic(shapeDef(row));
}
