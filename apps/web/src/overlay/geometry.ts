// Flat geometry in screen pixels: distances for hit-testing and the shapes the built-in graphics
// are made of. Pure functions on `[x, y]` points.

import type { Point } from '@talcmap/core';

/** Distance from a point to the segment a-b. */
export function distToSegment(p: Readonly<Point>, a: Readonly<Point>, b: Readonly<Point>): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  let t = len ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}

/** Distance from a point to a polyline (or to the edge of a ring when `closed`). */
export function distToPolyline(
  p: Readonly<Point>,
  pts: readonly Readonly<Point>[],
  closed = false,
): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(pts[0]![0] - p[0], pts[0]![1] - p[1]);
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, distToSegment(p, pts[i - 1]!, pts[i]!));
  if (closed) d = Math.min(d, distToSegment(p, pts[pts.length - 1]!, pts[0]!));
  return d;
}

/** True when a point lies inside a ring (even-odd rule). */
export function pointInPolygon(p: Readonly<Point>, ring: readonly Readonly<Point>[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Length of a polyline. */
export function pathLength(pts: readonly Readonly<Point>[]): number {
  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    length += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  }
  return length;
}

/** The middle of the segment a-b. */
export function mid(a: Readonly<Point>, b: Readonly<Point>): Point {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** Drops points closer than `min` pixels to the one before, as when a line is drawn by hand. */
export function thin<T extends Readonly<Point>>(pts: readonly T[], min: number): T[] {
  const out: T[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > min) out.push(p);
  }
  return out;
}

/** The outline of an axis-of-advance arrow, with where its name goes. */
export interface AxisShape {
  /** The arrow outline, a closed ring. */
  outline: Point[];
  /** Where the name is drawn, on the shaft. */
  mid: Point;
  /** Rotation of the name in degrees, kept upright. */
  rot: number;
}

/**
 * The hollow arrow of an axis of advance along a (smoothed) centre line. `scale` multiplies the
 * arrow's width and head, which are screen sizes: 9 px half-width, 26 px head.
 */
export function axisShape(line: readonly Readonly<Point>[], scale = 1): AxisShape {
  const hw = 9 * scale;
  const hl = 26 * scale;
  const hwid = 19 * scale;
  const cum = [0];
  let L = 0;
  for (let i = 1; i < line.length; i++) {
    L += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
    cum.push(L);
  }
  const cut = Math.max(L - hl, L * 0.3);
  const shaft: Point[] = [];
  let base: Point | undefined;
  for (let i = 0; i < line.length; i++) {
    if (cum[i]! < cut) shaft.push([line[i]![0], line[i]![1]]);
    else {
      const a = line[Math.max(0, i - 1)]!;
      const span = cum[i]! - (cum[i - 1] ?? 0) || 1;
      const t = (cut - (cum[i - 1] ?? 0)) / span;
      base = [a[0] + (line[i]![0] - a[0]) * t, a[1] + (line[i]![1] - a[1]) * t];
      break;
    }
  }
  const tip = line[line.length - 1] ?? [0, 0];
  shaft.push(base ?? [tip[0], tip[1]]);
  const normal = (i: number): Point => {
    const a = shaft[Math.max(0, i - 1)]!;
    const b = shaft[Math.min(shaft.length - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  };
  const left = shaft.map((p, i): Point => {
    const n = normal(i);
    return [p[0] + n[0] * hw, p[1] + n[1] * hw];
  });
  const right = shaft.map((p, i): Point => {
    const n = normal(i);
    return [p[0] - n[0] * hw, p[1] - n[1] * hw];
  });
  const n = normal(shaft.length - 1);
  const b = shaft[shaft.length - 1]!;
  const outline: Point[] = [
    ...left,
    [b[0] + n[0] * hwid, b[1] + n[1] * hwid],
    [tip[0], tip[1]],
    [b[0] - n[0] * hwid, b[1] - n[1] * hwid],
    ...right.reverse(),
  ];
  const mi = Math.floor(shaft.length * 0.45);
  const m = shaft[mi]!;
  const m2 = shaft[Math.min(mi + 1, shaft.length - 1)]!;
  let rot = (Math.atan2(m2[1] - m[1], m2[0] - m[0]) * 180) / Math.PI;
  if (rot > 90) rot -= 180;
  if (rot < -90) rot += 180;
  return { outline, mid: m, rot };
}
