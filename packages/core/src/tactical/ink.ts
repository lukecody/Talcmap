// Rubbing out part of a freehand stroke. Flat geometry: give it screen pixels, so the size of the
// eraser is what the user sees.

import type { Point } from '../geo/types.js';
import { dot, lerp, sub } from './plane.js';

/** A piece of a stroke: its points and, when the stroke has it, the pen pressure at each. */
export interface StrokePiece {
  /** The points, in order. */
  pts: Point[];
  /** Pen pressure for each point. Present when the stroke had pressure. */
  pressure?: number[];
}

/** Where the segment a-b is inside a circle, as a range of t from 0 to 1, or null when it is not. */
function insideRange(
  a: Readonly<Point>,
  b: Readonly<Point>,
  centre: Readonly<Point>,
  radius: number,
): [number, number] | null {
  const d = sub(b, a);
  const f = sub(a, centre);
  const qa = dot(d, d);
  const qc = dot(f, f) - radius * radius;
  if (qa === 0) return qc <= 0 ? [0, 1] : null;
  const qb = 2 * dot(f, d);
  const disc = qb * qb - 4 * qa * qc;
  if (disc <= 0) return null;
  const root = Math.sqrt(disc);
  const t0 = Math.max(0, (-qb - root) / (2 * qa));
  const t1 = Math.min(1, (-qb + root) / (2 * qa));
  return t0 < t1 ? [t0, t1] : null;
}

/**
 * Rubs a round eraser over a stroke. Returns the pieces of the stroke left outside the eraser, cut
 * cleanly at its edge, or null when the eraser did not touch the stroke. Pieces too short to draw
 * (a single point) are dropped, so the result may be empty: the whole stroke is gone.
 */
export function eraseStroke(
  pts: readonly Readonly<Point>[],
  pressure: readonly number[] | undefined,
  centre: Readonly<Point>,
  radius: number,
): StrokePiece[] | null {
  const has = pressure !== undefined && pressure.length === pts.length;
  const at = (i: number): number => (has ? pressure[i]! : 0.5);
  const pieces: StrokePiece[] = [];
  let run: { pts: Point[]; pressure: number[] } = { pts: [], pressure: [] };
  let touched = false;
  const push = (p: Readonly<Point>, w: number): void => {
    const last = run.pts[run.pts.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) return;
    run.pts.push([p[0], p[1]]);
    run.pressure.push(w);
  };
  const cut = (): void => {
    if (run.pts.length > 1) {
      pieces.push(has ? run : { pts: run.pts });
    }
    run = { pts: [], pressure: [] };
  };
  if (pts.length === 1) {
    const p = pts[0]!;
    return Math.hypot(p[0] - centre[0], p[1] - centre[1]) <= radius ? [] : null;
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const range = insideRange(a, b, centre, radius);
    if (!range) {
      push(a, at(i));
      push(b, at(i + 1));
      continue;
    }
    touched = true;
    const [t0, t1] = range;
    const mix = (t: number): number => at(i) + (at(i + 1) - at(i)) * t;
    if (t0 > 0) {
      push(a, at(i));
      push(lerp(a, b, t0), mix(t0));
    }
    cut();
    if (t1 < 1) {
      push(lerp(a, b, t1), mix(t1));
      push(b, at(i + 1));
    }
  }
  cut();
  return touched ? pieces : null;
}
