// Great-circle geodesy on a sphere.
//
// Accuracy: the Earth is treated as a sphere of radius 6 378 137 m, the WGS84 semi-major axis and
// the same sphere Web Mercator uses, so distances, the map scale and the Training Area grid all
// agree with each other. Against the real WGS84 ellipsoid the error in a distance is at most about
// 0.7 % (worst for north-south lines at the equator, where the sphere reads long), about 0.35 % at
// the poles, and within 0.3 % at UK latitudes. That is 30 m in 10 km at worst in the UK: fine for
// planning, not for survey or gunnery. Bearings are great-circle bearings from true north.

import type { LonLat } from './types.js';

/** Radius of the sphere used for all distance work, in metres (the WGS84 semi-major axis). */
export const EARTH_RADIUS = 6_378_137;

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** Wraps a longitude into the range -180 (inclusive) to 180 (exclusive). */
export function wrapLon(lon: number): number {
  const w = ((((lon + 180) % 360) + 360) % 360) - 180;
  return w === 0 ? 0 : w;
}

/** Great-circle distance between two positions in metres (haversine). */
export function distance(a: Readonly<LonLat>, b: Readonly<LonLat>): number {
  const lat1 = a[1] * RAD;
  const lat2 = b[1] * RAD;
  const dLat = lat2 - lat1;
  const dLon = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Initial bearing from `a` to `b` in degrees clockwise from true north, 0 (inclusive) to 360
 * (exclusive). Returns 0 when the two positions are the same.
 */
export function initialBearing(a: Readonly<LonLat>, b: Readonly<LonLat>): number {
  const lat1 = a[1] * RAD;
  const lat2 = b[1] * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  if (Math.abs(x) < 1e-15 && Math.abs(y) < 1e-15) return 0;
  return (Math.atan2(y, x) * DEG + 360) % 360;
}

/** The position reached by travelling `metres` from `from` on an initial bearing in degrees. */
export function destination(from: Readonly<LonLat>, bearingDeg: number, metres: number): LonLat {
  const lat1 = from[1] * RAD;
  const lon1 = from[0] * RAD;
  const brg = bearingDeg * RAD;
  const d = metres / EARTH_RADIUS;
  const sinLat2 = Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brg);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brg) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
    );
  return [wrapLon(lon2 * DEG), lat2 * DEG];
}

/** The point half way along the great circle between two positions. */
export function midpoint(a: Readonly<LonLat>, b: Readonly<LonLat>): LonLat {
  const lat1 = a[1] * RAD;
  const lon1 = a[0] * RAD;
  const lat2 = b[1] * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const bx = Math.cos(lat2) * Math.cos(dLon);
  const by = Math.cos(lat2) * Math.sin(dLon);
  const lat = Math.atan2(
    Math.sin(lat1) + Math.sin(lat2),
    Math.sqrt((Math.cos(lat1) + bx) ** 2 + by ** 2),
  );
  const lon = lon1 + Math.atan2(by, Math.cos(lat1) + bx);
  return [wrapLon(lon * DEG), lat * DEG];
}

/** Total great-circle length of a line through the given positions, in metres. */
export function polylineLength(pts: readonly Readonly<LonLat>[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += distance(pts[i - 1]!, pts[i]!);
  return total;
}

/**
 * Rounds a position to a number of decimal places. Seven places (the default) is about 11 mm on
 * the ground, which keeps board files short without losing anything a plan needs.
 */
export function roundLonLat(p: Readonly<LonLat>, places = 7): LonLat {
  const k = 10 ** places;
  const r = (v: number): number => {
    const out = Math.round(v * k) / k;
    return out === 0 ? 0 : out;
  };
  return [r(p[0]), r(p[1])];
}
