// Range rings and arcs, true to scale on the ground. Unlike the other graphics these are worked
// out on the sphere (great-circle distance and bearing), so a 1 km ring is 1 km whatever the map.

import type { LonLat } from '../geo/types.js';
import { degToMils, MILS_PER_CIRCLE, normaliseBearing } from '../geo/angles.js';
import { destination, distance, initialBearing } from '../geo/sphere.js';

/** The keys in a range ring's `props` that hold its radii, in metres. */
export const RING_KEYS = ['r1', 'r2', 'r3', 'r4'] as const;

/** A range ring's radii in metres, smallest first, read from its `props`. */
export function ringRadii(props: Record<string, unknown> | undefined): number[] {
  const out: number[] = [];
  for (const key of RING_KEYS) {
    const v = props?.[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 2e7) out.push(v);
  }
  return out.sort((p, q) => p - q);
}

/** The positions of a circle of a given radius in metres round a centre, as a closed ring. */
export function rangeCircle(centre: Readonly<LonLat>, radius: number, steps = 96): LonLat[] {
  const out: LonLat[] = [];
  for (let i = 0; i < steps; i++) out.push(destination(centre, (i * 360) / steps, radius));
  return out;
}

/** An arc of fire: limits as bearings in degrees from true north, ranges in metres. */
export interface Sector {
  /** Bearing of the left limit. */
  left: number;
  /** Bearing of the right limit, clockwise from the left. */
  right: number;
  /** Nearest range. 0 for none. */
  min: number;
  /** Furthest range. */
  max: number;
}

/**
 * Reads an arc from its control points (centre, end of the left limit, end of the right limit)
 * and `props.min`. The furthest range is the length of the left limit. Null with too few points.
 */
export function sectorOf(
  pts: readonly Readonly<LonLat>[],
  props?: Record<string, unknown>,
): Sector | null {
  const [c, l, r] = pts;
  if (!c || !l || !r) return null;
  const max = distance(c, l);
  if (max <= 0) return null;
  const min = props?.['min'];
  return {
    left: initialBearing(c, l),
    right: initialBearing(c, r),
    min: typeof min === 'number' && min > 0 && min < max ? min : 0,
    max,
  };
}

/** Degrees swept clockwise from the left limit to the right: more than 0, up to 360. */
export function sectorSweep(sector: Pick<Sector, 'left' | 'right'>): number {
  const sweep = normaliseBearing(sector.right - sector.left);
  return sweep === 0 ? 360 : sweep;
}

/** The positions along an arc at one range, from the left limit clockwise to the right. */
export function sectorArc(
  centre: Readonly<LonLat>,
  sector: Sector,
  range: number,
  stepDeg = 3,
): LonLat[] {
  const sweep = sectorSweep(sector);
  const n = Math.max(2, Math.ceil(sweep / stepDeg));
  const out: LonLat[] = [];
  for (let i = 0; i <= n; i++) {
    out.push(destination(centre, sector.left + (sweep * i) / n, range));
  }
  return out;
}

/** The closed outline of an arc of fire: out along the left limit, round, and back. */
export function sectorOutline(centre: Readonly<LonLat>, sector: Sector, stepDeg = 3): LonLat[] {
  const outer = sectorArc(centre, sector, sector.max, stepDeg);
  if (sector.min > 0)
    return [...outer, ...sectorArc(centre, sector, sector.min, stepDeg).reverse()];
  return [[centre[0], centre[1]], ...outer];
}

/** A bearing as the short text drawn on a limit: `045° 0800 mils`. */
export function limitText(bearing: number): string {
  const d = normaliseBearing(bearing);
  const mils = Math.round(degToMils(d)) % MILS_PER_CIRCLE;
  return `${String(Math.round(d) % 360).padStart(3, '0')}° ${String(mils).padStart(4, '0')} mils`;
}
