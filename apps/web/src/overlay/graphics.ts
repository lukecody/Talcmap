// Building blocks for graphic types: the defaults a GraphicDef falls back on, exported so a new
// type only writes the parts that make it different.

import type { GraphicItem, Point } from '@talcmap/core';
import { spline, svgPath } from '@talcmap/core';
import { distToPolyline, mid, pointInPolygon } from './geometry.js';
import type {
  GraphicContext,
  GraphicDef,
  Handle,
  RenderContext,
  ResolvedStyle,
} from './registry.js';
import { box, textWidth } from './layout.js';
import type { LabelLayout } from './layout.js';
import { colour, num, textAt } from './scene.js';

/** Accent colour of selections, drafts and handles. */
export const ACCENT = '#2f62d9';

/** SVG stroke attributes for a resolved style. */
export function strokeAttrs(style: ResolvedStyle): string {
  const dash = style.dash
    ? ` stroke-dasharray="${style.dash.map((n) => num(n, 2)).join(' ')}"`
    : '';
  return `stroke="${colour(style.colour, '#101012')}" stroke-width="${num(style.width, 2)}"${dash} stroke-linejoin="round"`;
}

/** The line a graphic's points make: straight, or a smooth curve through them when `smooth`. */
export function lineThrough(pts: readonly Point[], smooth = false, closed = false): Point[] {
  if (smooth && pts.length > 2) return spline(pts, closed, closed ? 8 : 10);
  return pts.map((p) => [p[0], p[1]]);
}

/** One handle on each control point, and one between each pair for pulling out a new point. */
export function defaultHandles(pts: readonly Point[], closed = false): Handle[] {
  const handles: Handle[] = pts.map((at, index) => ({ at: [at[0], at[1]], index, kind: 'vertex' }));
  const last = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < last; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 28) continue;
    handles.push({ at: mid(a, b), index: i + 1, kind: 'midpoint' });
  }
  return handles;
}

/** Hit-tests an outline: inside a closed one counts, as does being within `tolerance` of the line. */
export function hitOutline(
  outline: readonly Point[],
  closed: boolean,
  point: Readonly<Point>,
  tolerance: number,
): number | null {
  if (closed && outline.length > 2 && pointInPolygon(point, outline)) return 0;
  const d = distToPolyline(point, outline, closed);
  return d <= tolerance ? d : null;
}

/** The type's label at both ends of a line, set just beyond each end. */
export function endLabels(
  pts: readonly Point[],
  label: string,
  layout?: LabelLayout,
  size = 11.5,
): string {
  if (!label || pts.length < 2) return '';
  const n = pts.length;
  let out = '';
  for (const [a, b] of [
    [pts[0]!, pts[1]!],
    [pts[n - 1]!, pts[n - 2]!],
  ] as const) {
    const dx = a[0] - b[0];
    const dy = a[1] - b[1];
    const l = Math.hypot(dx, dy) || 1;
    const w = textWidth(label, size) + 5;
    const h = size + 5;
    const candidates = [15, 24, 34].flatMap((d) =>
      [0, w / 2, -w / 2].map((offset) =>
        box(a[0] + (dx / l) * d + offset, a[1] + (dy / l) * d, w, h),
      ),
    );
    const best = layout ? layout.place(candidates, true) : candidates[0];
    if (best) out += textAt(best.left + w / 2, best.top + h / 2, label, { size, weight: 650 });
  }
  if (!out) {
    const [x, y] = pts[0]!;
    const w = textWidth(label, size) + 5,
      h = size + 5;
    const slots = [-1, 1].flatMap((dir) => [
      box(x + dir * (w / 2 + 6), y, w, h),
      box(x, y + dir * 40, w, h),
    ]);
    const slot = layout?.place(slots, true) ?? slots[0]!;
    const tx = slot.left + w / 2,
      ty = slot.top + h / 2;
    return (
      `<path d="M${num(x)} ${num(y)}L${num(tx)} ${num(ty)}" stroke="#101012"/>` +
      textAt(tx, ty, label, { size, weight: 650 })
    );
  }
  return out;
}

/** The dashed preview of a graphic that is still being drawn, with a dot on each point placed. */
export function draftMarkup(
  def:
    | Pick<GraphicDef, 'geometry' | 'minPoints' | 'outline' | 'outlineClosed' | 'draft' | 'type'>
    | undefined,
  placed: readonly Point[],
  cursor: Readonly<Point> | null,
  ctx: RenderContext,
): string {
  const pts: Point[] = placed.map((p) => [p[0], p[1]]);
  if (cursor) pts.push([cursor[0], cursor[1]]);
  let body = '';
  if (def?.draft) body = def.draft(pts, ctx);
  else if (def && pts.length >= def.minPoints) {
    const closed = def.outlineClosed ?? def.geometry === 'area';
    const ghost: GraphicItem = {
      id: '',
      kind: 'graphic',
      talc: '',
      type: def.type,
      name: '',
      pts: [],
    };
    const d = svgPath(def.outline(ghost, pts, ctx), closed, 1);
    body = `<path d="${d}" fill="${closed ? 'rgba(47,98,217,.08)' : 'none'}" stroke="${ACCENT}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
  } else if (pts.length > 1) {
    body = `<path d="${svgPath(pts, false, 1)}" fill="none" stroke="${ACCENT}" stroke-width="2" stroke-dasharray="5 4"/>`;
  }
  const dots = placed
    .map(
      (p) =>
        `<circle cx="${num(p[0])}" cy="${num(p[1])}" r="4" fill="#fff" stroke="${ACCENT}" stroke-width="2"/>`,
    )
    .join('');
  return body + dots;
}

/** A graphic type the build does not know, drawn as a plain line through its points (rule 3). */
export const PLAIN_LINE: GraphicDef = {
  type: '',
  name: 'Graphic',
  description: 'A graphic from a newer version of Talcmap, drawn as a plain line.',
  geometry: 'line',
  minPoints: 2,
  label: (name) => name,
  render(_graphic, pts, ctx: GraphicContext) {
    return (
      `<path d="${svgPath(pts, false, 1)}" fill="none" ${strokeAttrs(ctx.style)}/>` +
      endLabels(pts, ctx.label)
    );
  },
  outline: (_graphic, pts) => pts,
};
