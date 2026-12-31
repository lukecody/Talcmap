// Local tangent plane: a flat east/north grid in metres laid over the sphere at an origin.
//
// Accuracy: this is the equirectangular approximation. It is exact at the origin and the
// north-south scale is exact everywhere. The east-west error grows with distance north or south of
// the origin, by a factor of roughly tan(origin latitude) x north / EARTH_RADIUS: about 0.2 % at
// 10 km north of an origin at 52 N, and under one part in a million across the Training Area,
// whose origin is on the equator. Use it for local work (a few tens of kilometres) and pick an
// origin near the action.

import { EARTH_RADIUS } from './sphere.js';
import type { LonLat, Point } from './types.js';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** Converts a position to `[east, north]` metres from an origin. */
export function toLocal(origin: Readonly<LonLat>, p: Readonly<LonLat>): Point {
  const east = (p[0] - origin[0]) * RAD * EARTH_RADIUS * Math.cos(origin[1] * RAD);
  const north = (p[1] - origin[1]) * RAD * EARTH_RADIUS;
  return [east, north];
}

/** Converts `[east, north]` metres from an origin back to a position. */
export function fromLocal(origin: Readonly<LonLat>, en: Readonly<Point>): LonLat {
  const lon = origin[0] + (en[0] / (EARTH_RADIUS * Math.cos(origin[1] * RAD))) * DEG;
  const lat = origin[1] + (en[1] / EARTH_RADIUS) * DEG;
  return [lon, lat];
}

/** Moves a position by a number of metres east and north (negative for west and south). */
export function offsetLonLat(p: Readonly<LonLat>, east: number, north: number): LonLat {
  return fromLocal(p, [east, north]);
}
