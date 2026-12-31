// Curve smoothing on a flat plane. Project positions first (to Web Mercator, screen pixels or
// local metres), smooth, then draw. Smoothing raw longitude and latitude also works for short
// lines but bends slightly differently from what the map shows.

import type { Point } from './types.js';

/**
 * Catmull-Rom spline through the given points, sampled into a dense polyline.
 * `per` is the number of samples per segment. With fewer than three points the input is returned
 * as a copy. A closed spline loops back to the first point without repeating it.
 */
export function spline(pts: readonly Readonly<Point>[], closed = false, per = 8): Point[] {
  const n = pts.length;
  const out: Point[] = [];
  if (n < 3) return pts.map((p) => [p[0], p[1]]);
  const at = (i: number): Readonly<Point> =>
    closed ? pts[(i + n) % n]! : pts[Math.max(0, Math.min(n - 1, i))]!;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let j = 0; j < per; j++) {
      const t = j / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const c = (k: 0 | 1): number =>
        0.5 *
        (2 * p1[k] +
          (-p0[k] + p2[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
          (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([c(0), c(1)]);
    }
  }
  if (!closed) {
    const last = pts[n - 1]!;
    out.push([last[0], last[1]]);
  }
  return out;
}

/**
 * SVG path data (`M x yL x y...`) through the given points, with `Z` when closed. Coordinates are
 * rounded to `places` decimal places: 0 suits metres or large pixel spaces, 1 or 2 suits screens.
 */
export function svgPath(pts: readonly Readonly<Point>[], close = false, places = 0): string {
  const k = 10 ** places;
  // Adding 0 turns -0 into 0 so it never prints as "-0".
  const r = (v: number): number => Math.round(v * k) / k + 0;
  return 'M' + pts.map((p) => `${r(p[0])} ${r(p[1])}`).join('L') + (close ? 'Z' : '');
}
