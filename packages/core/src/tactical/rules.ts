// Draw rules: how the clicks a user makes become a graphic's control points, and how the points
// that depend on others follow when one is dragged. Flat geometry with y down (see plane.ts).

import type { Point } from '../geo/types.js';
import type { TacticalGraphic } from './catalogue.js';
import { DRAW_RULES } from './catalogue.js';
import { add, along, dist, dot, lerp, mid, mul, perp, sub, turn, unit } from './plane.js';
import { axisHead } from './shapes.js';

const copy = (pts: readonly Readonly<Point>[]): Point[] => pts.map((p) => [p[0], p[1]]);

/** The side a new graphic's third point starts on: the left of the direction it was drawn in. */
const left = (u: Readonly<Point>): Point => mul(perp(u), -1);

/** True when enough points have been clicked to make the graphic. */
export function enoughClicks(row: TacticalGraphic, clicked: number): boolean {
  return clicked >= DRAW_RULES[row.rule].clicks;
}

/**
 * The control points a graphic gets from the points clicked so far. Rules with points that are not
 * clicked (a width, a depth, an arrow tip) add them at sensible defaults. With too few clicks to
 * make anything, the clicks come back as they are.
 */
export function derivePoints(row: TacticalGraphic, clicked: readonly Readonly<Point>[]): Point[] {
  const pts = copy(clicked);
  const a = pts[0];
  const b = pts[1];
  if (!a || !b || dist(a, b) <= 0) return pts;
  const u = unit(sub(b, a));
  const length = dist(a, b);
  switch (row.rule) {
    case 'axis': {
      const tip = pts[pts.length - 1]!;
      const before = pts[pts.length - 2]!;
      const d = unit(sub(tip, before));
      let total = 0;
      for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1]!, pts[i]!);
      const head = Math.min(total * 0.24, dist(tip, before) * 0.7);
      return [...pts, add(along(tip, d, -head), mul(perp(d), head * 0.6))];
    }
    case 'bar':
      return [a, b, along(mid(a, b), left(u), length * (row.depth ?? 0.6))];
    case 'hook':
      return [a, b, along(b, left(u), length * 0.45)];
    case 'fan':
      return pts.length > 2 ? pts.slice(0, 3) : [a, b, add(a, turn(sub(b, a), 55))];
    case 'four':
      return [
        a,
        b,
        add(a, mul(add(mul(left(u), 0.85), mul(u, -0.4)), length * 0.8)),
        add(b, mul(add(mul(left(u), 0.85), mul(u, 0.4)), length * 0.8)),
      ];
    case 'flanks':
      return [a, b, lerp(a, b, 0.38), lerp(a, b, 0.62)];
    case 'turn':
      return [a, b, along(mid(a, b), left(u), length * 0.2071)];
    case 'seize':
      return [a, b, along(a, u, -length * 0.2)];
    case 'sector':
      return pts.length > 2 ? pts.slice(0, 3) : [a, b, add(a, turn(sub(b, a), 45))];
    default:
      return pts;
  }
}

/**
 * Tidies a graphic's points after one of them has been dragged: `next` is the points with point
 * `index` moved, `prev` the points before. Points that depend on others are put back where the
 * rule wants them (a depth point stays square to its bar; an axis keeps its head size).
 */
export function settlePoints(
  row: TacticalGraphic,
  prev: readonly Readonly<Point>[],
  next: readonly Readonly<Point>[],
  index: number,
): Point[] {
  const pts = copy(next);
  const spec = DRAW_RULES[row.rule];
  if (pts.length < spec.points || prev.length < spec.points) return pts;
  if (row.rule === 'axis') {
    // Works when a point has been added to or taken from the centre line as well as moved.
    const last = pts.length - 1;
    if (index === last && prev.length === next.length) return pts;
    const was = axisHead(prev);
    const tip = pts[last - 1]!;
    const d = unit(sub(tip, pts[last - 2]!));
    pts[last] = add(along(tip, d, -was.length), mul(perp(d), was.side));
    return pts;
  }
  if (prev.length !== next.length) return pts;
  const [a, b] = pts as [Point, Point];
  const [pa, pb] = prev as unknown as [Point, Point];
  switch (row.rule) {
    case 'bar': {
      const n = perp(unit(sub(b, a)));
      const m = mid(a, b);
      const depth =
        index === 2
          ? dot(sub(pts[2]!, m), n)
          : dot(sub(prev[2]!, mid(pa, pb)), perp(unit(sub(pb, pa))));
      pts[2] = along(m, n, depth);
      return pts;
    }
    case 'hook': {
      const n = perp(unit(sub(b, a)));
      const reach =
        index === 2 ? dot(sub(pts[2]!, b), n) : dot(sub(prev[2]!, pb), perp(unit(sub(pb, pa))));
      pts[2] = along(b, n, reach);
      return pts;
    }
    case 'turn': {
      const n = perp(unit(sub(b, a)));
      const from = index === 2 ? pts : prev;
      const side =
        dot(sub(from[2]!, mid(from[0]!, from[1]!)), perp(unit(sub(from[1]!, from[0]!)))) < 0
          ? -1
          : 1;
      pts[2] = along(mid(a, b), n, side * dist(a, b) * 0.2071);
      return pts;
    }
    case 'seize':
      if (index === 0) pts[2] = add(prev[2]!, sub(a, pa));
      return pts;
    case 'four':
      if (index === 0) pts[2] = add(prev[2]!, sub(a, pa));
      if (index === 1) pts[3] = add(prev[3]!, sub(b, pb));
      return pts;
    default:
      return pts;
  }
}
