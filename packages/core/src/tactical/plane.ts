// Flat geometry for tactical graphics. Everything here works on a plane with x to the right and
// y DOWN, as on a screen, so "clockwise" and "right-hand side" mean what they look like on the map.
// The same functions draw in screen pixels (the editor) and in local metres (exporters).

import type { Point } from '../geo/types.js';

/** a + b. */
export const add = (a: Readonly<Point>, b: Readonly<Point>): Point => [a[0] + b[0], a[1] + b[1]];
/** a - b. */
export const sub = (a: Readonly<Point>, b: Readonly<Point>): Point => [a[0] - b[0], a[1] - b[1]];
/** a scaled by s. */
export const mul = (a: Readonly<Point>, s: number): Point => [a[0] * s, a[1] * s];
/** Dot product. */
export const dot = (a: Readonly<Point>, b: Readonly<Point>): number => a[0] * b[0] + a[1] * b[1];
/** Length of a vector. */
export const len = (a: Readonly<Point>): number => Math.hypot(a[0], a[1]);
/** Distance between two points. */
export const dist = (a: Readonly<Point>, b: Readonly<Point>): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The point a fraction `t` of the way from a to b. */
export const lerp = (a: Readonly<Point>, b: Readonly<Point>, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
/** The middle of a-b. */
export const mid = (a: Readonly<Point>, b: Readonly<Point>): Point => lerp(a, b, 0.5);
/** a + b scaled by s. */
export const along = (a: Readonly<Point>, b: Readonly<Point>, s: number): Point => [
  a[0] + b[0] * s,
  a[1] + b[1] * s,
];

/** A vector of length 1 in the same direction. A zero vector gives `[1, 0]`. */
export function unit(a: Readonly<Point>): Point {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l] : [1, 0];
}

/** The vector turned a quarter turn clockwise on screen: the right-hand side of a direction. */
export const perp = (a: Readonly<Point>): Point => [-a[1], a[0]];

/** The vector turned clockwise on screen by an angle in degrees. */
export function turn(a: Readonly<Point>, deg: number): Point {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [a[0] * c - a[1] * s, a[0] * s + a[1] * c];
}

/** The screen angle of a direction in degrees: 0 is right, 90 is down. */
export const angleOf = (a: Readonly<Point>): number => (Math.atan2(a[1], a[0]) * 180) / Math.PI;

/** A text rotation in degrees that follows a direction but never reads upside down. */
export function readable(a: Readonly<Point>): number {
  let rot = angleOf(a);
  if (rot > 90) rot -= 180;
  if (rot < -90) rot += 180;
  return Math.abs(rot) < 0.05 ? 0 : rot;
}

/** Limits v to the range lo..hi. */
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Length of a polyline. */
export function polyLength(pts: readonly Readonly<Point>[], closed = false): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1]!, pts[i]!);
  if (closed && pts.length > 1) total += dist(pts[pts.length - 1]!, pts[0]!);
  return total;
}

/** A position on a polyline with the direction of travel there. */
export interface Station {
  /** The point. */
  p: Point;
  /** Unit direction of travel. */
  d: Point;
}

/** The point `s` along a polyline (clamped to its ends) and the direction there. */
export function stationAt(pts: readonly Readonly<Point>[], s: number, closed = false): Station {
  const n = pts.length;
  if (n === 0) return { p: [0, 0], d: [1, 0] };
  if (n === 1) return { p: [pts[0]![0], pts[0]![1]], d: [1, 0] };
  const segs = closed ? n : n - 1;
  let left = Math.max(0, s);
  for (let i = 0; i < segs; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const l = dist(a, b);
    if (left <= l || i === segs - 1) {
      const t = l > 1e-12 ? Math.min(1, left / l) : 0;
      return { p: lerp(a, b, t), d: unit(sub(b, a)) };
    }
    left -= l;
  }
  const a = pts[n - 2]!;
  const b = pts[n - 1]!;
  return { p: [b[0], b[1]], d: unit(sub(b, a)) };
}

/** The part of an open polyline between two distances along it. */
export function slice(pts: readonly Readonly<Point>[], from: number, to: number): Point[] {
  const out: Point[] = [stationAt(pts, from).p];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += dist(pts[i - 1]!, pts[i]!);
    if (acc > from + 1e-9 && acc < to - 1e-9) out.push([pts[i]![0], pts[i]![1]]);
  }
  out.push(stationAt(pts, to).p);
  return out;
}

/** Evenly spaced stations along a polyline: `count` of them, centred in equal cells. */
export function stations(
  pts: readonly Readonly<Point>[],
  spacing: number,
  closed = false,
  least = 1,
): Station[] {
  const total = polyLength(pts, closed);
  if (total <= 0 || spacing <= 0) return [];
  const count = Math.max(least, Math.min(400, Math.round(total / spacing)));
  const step = total / count;
  const out: Station[] = [];
  for (let i = 0; i < count; i++) out.push(stationAt(pts, (i + 0.5) * step, closed));
  return out;
}

/** A polyline moved sideways by `d` (positive to the right of travel), with mitred corners. */
export function offset(pts: readonly Readonly<Point>[], d: number): Point[] {
  const n = pts.length;
  if (n < 2) return pts.map((p) => [p[0], p[1]]);
  return pts.map((p, i) => {
    const a = unit(sub(p, pts[Math.max(0, i - 1)]!));
    const b = unit(sub(pts[Math.min(n - 1, i + 1)]!, p));
    const before = i === 0 ? b : a;
    const after = i === n - 1 ? a : b;
    const bis = unit(add(perp(before), perp(after)));
    // The mitre grows as the corner sharpens; cap it so hairpins do not spike.
    const cos = Math.max(0.35, dot(bis, perp(before)));
    return along(p, bis, d / cos);
  });
}

/** Points on a circular arc from angle a0 to a1 (screen degrees, clockwise when a1 > a0). */
export function arc(c: Readonly<Point>, r: number, a0: number, a1: number, steps = 0): Point[] {
  const n = steps || Math.max(6, Math.ceil(Math.abs(a1 - a0) / 7));
  const out: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return out;
}

/** A full circle as a closed ring (first point not repeated). */
export function circle(c: Readonly<Point>, r: number, steps = 48): Point[] {
  return arc(c, r, 0, 360 - 360 / steps, steps - 1);
}

/** The two barbs of an open arrowhead: `[left barb, tip, right barb]`. */
export function head(
  tip: Readonly<Point>,
  dir: Readonly<Point>,
  size: number,
  spread = 0.5,
): Point[] {
  const d = unit(dir);
  const back = along(tip, d, -size);
  return [
    along(back, perp(d), -size * spread),
    [tip[0], tip[1]],
    along(back, perp(d), size * spread),
  ];
}

/** A zigzag from a to b with `peaks` points each side of the line. */
export function zigzag(
  a: Readonly<Point>,
  b: Readonly<Point>,
  amp: number,
  peaks: number,
): Point[] {
  const out: Point[] = [[a[0], a[1]]];
  const n = Math.max(1, peaks) * 2;
  const side = perp(unit(sub(b, a)));
  for (let i = 0; i < n; i++) {
    out.push(along(lerp(a, b, (i + 0.5) / n), side, i % 2 ? amp : -amp));
  }
  out.push([b[0], b[1]]);
  return out;
}

/** A quadratic curve from a to b pulled towards c, as a polyline. */
export function curve(
  a: Readonly<Point>,
  c: Readonly<Point>,
  b: Readonly<Point>,
  steps = 16,
): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push(lerp(lerp(a, c, t), lerp(c, b, t), t));
  }
  return out;
}

/** The average of the points. */
export function centroid(pts: readonly Readonly<Point>[]): Point {
  if (!pts.length) return [0, 0];
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / pts.length, y / pts.length];
}

/** The centre of area of a ring; falls back to the average for a ring with no area. */
export function areaCentre(ring: readonly Readonly<Point>[]): Point {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const p = ring[j]!;
    const q = ring[i]!;
    const f = p[0] * q[1] - q[0] * p[1];
    a += f;
    x += (p[0] + q[0]) * f;
    y += (p[1] + q[1]) * f;
  }
  return Math.abs(a) < 1e-9 ? centroid(ring) : [x / (3 * a), y / (3 * a)];
}

/** Signed area of a ring: positive when it runs clockwise on screen. */
export function signedArea(ring: readonly Readonly<Point>[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j]![0] * ring[i]![1] - ring[i]![0] * ring[j]![1];
  }
  return a / 2;
}

/** True when a point lies inside a ring (even-odd rule). */
export function inRing(p: Readonly<Point>, ring: readonly Readonly<Point>[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}

/** Parallel hatch lines across a ring, `spacing` apart, at an angle in screen degrees. */
export function hatch(ring: readonly Readonly<Point>[], spacing: number, deg = -45): Point[][] {
  if (ring.length < 3 || spacing <= 0) return [];
  // Work in a frame turned so the hatch lines are horizontal, then turn the answers back.
  const turned = ring.map((p) => turn(p, -deg));
  const ys = turned.map((p) => p[1]);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const out: Point[][] = [];
  // Lines are counted from the ring's first point, so the pattern moves with the shape.
  const anchor = turned[0]![1];
  const first = anchor + Math.ceil((lo - anchor) / spacing) * spacing - spacing;
  for (let y = first + spacing / 2, guard = 0; y < hi && guard < 600; y += spacing, guard++) {
    if (y <= lo) continue;
    const xs: number[] = [];
    for (let i = 0, j = turned.length - 1; i < turned.length; j = i++) {
      const a = turned[i]!;
      const b = turned[j]!;
      if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      out.push([turn([xs[i]!, y], deg), turn([xs[i + 1]!, y], deg)]);
    }
  }
  return out;
}

/** Distance from a point to the segment a-b, and how far along it the nearest point is (0 to 1). */
export function nearestOnSegment(
  p: Readonly<Point>,
  a: Readonly<Point>,
  b: Readonly<Point>,
): { point: Point; t: number; distance: number } {
  const d = sub(b, a);
  const l2 = dot(d, d);
  const t = l2 > 0 ? clamp(dot(sub(p, a), d) / l2, 0, 1) : 0;
  const point = lerp(a, b, t);
  return { point, t, distance: dist(p, point) };
}
