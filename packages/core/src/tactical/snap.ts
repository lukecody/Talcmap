// Snapping: pulling a point being placed or dragged on to a nearby point or line of another
// graphic. Flat geometry: give it screen pixels so the reach is what the user sees.

import type { Point } from '../geo/types.js';
import { dist, nearestOnSegment } from './plane.js';

/** Something a point can snap to: the control points and the lines of one graphic. */
export interface SnapTarget {
  /** Points to snap to exactly. */
  points: readonly Readonly<Point>[];
  /** Lines to snap on to. */
  lines?: readonly (readonly Readonly<Point>[])[];
}

/** Where a point snapped to. */
export interface SnapResult {
  /** The snapped position. */
  point: Point;
  /** What it snapped to. */
  kind: 'point' | 'line';
  /** How far it moved. */
  distance: number;
}

/**
 * Finds where `p` should snap to, or null when nothing is within `reach`. A point within reach
 * always beats a line, so corners meet corners; otherwise the nearest line wins.
 */
export function snapPoint(
  p: Readonly<Point>,
  targets: readonly SnapTarget[],
  reach: number,
): SnapResult | null {
  let best: SnapResult | null = null;
  for (const target of targets) {
    for (const q of target.points) {
      const d = dist(p, q);
      if (d <= reach && (!best || d < best.distance)) {
        best = { point: [q[0], q[1]], kind: 'point', distance: d };
      }
    }
  }
  if (best) return best;
  for (const target of targets) {
    for (const line of target.lines ?? []) {
      for (let i = 1; i < line.length; i++) {
        const near = nearestOnSegment(p, line[i - 1]!, line[i]!);
        if (near.distance <= reach && (!best || near.distance < best.distance)) {
          best = { point: near.point, kind: 'line', distance: near.distance };
        }
      }
    }
  }
  return best;
}
