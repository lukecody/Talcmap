// Spherical Web Mercator (EPSG:3857), the projection MapLibre and most web maps draw in.

import { EARTH_RADIUS } from './sphere.js';
import type { LonLat, Point } from './types.js';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** The furthest latitude Web Mercator can show, north or south. The world is square at this cut. */
export const MERCATOR_MAX_LAT = 85.0511287798066;

/** Tile size in pixels that MapLibre GL zoom levels are based on. Classic raster maps use 256. */
export const DEFAULT_TILE_SIZE = 512;

/**
 * Projects a position to Web Mercator `[x, y]` in metres, x east and y north of (0, 0).
 * Latitudes beyond {@link MERCATOR_MAX_LAT} are clamped.
 */
export function mercatorProject(p: Readonly<LonLat>): Point {
  const lat = Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, p[1]));
  const x = EARTH_RADIUS * p[0] * RAD;
  // atanh(sin(lat)) is the usual ln(tan(pi/4 + lat/2)), written so the equator is exactly 0.
  const y = EARTH_RADIUS * Math.atanh(Math.sin(lat * RAD));
  return [x, y];
}

/** Converts Web Mercator `[x, y]` metres back to a position. */
export function mercatorUnproject(xy: Readonly<Point>): LonLat {
  const lon = (xy[0] / EARTH_RADIUS) * DEG;
  const lat = (2 * Math.atan(Math.exp(xy[1] / EARTH_RADIUS)) - Math.PI / 2) * DEG;
  return [lon, lat];
}

/** Width of the whole world in pixels at a zoom level. */
export function worldSize(zoom: number, tileSize = DEFAULT_TILE_SIZE): number {
  return tileSize * 2 ** zoom;
}

/**
 * Projects a position to world pixels at a zoom level: x grows east from longitude -180 and y
 * grows south from the top of the map, as on screen. Subtract the pixel position of the view's
 * top-left corner to get screen coordinates for an unrotated map.
 */
export function lonLatToWorldPixel(
  p: Readonly<LonLat>,
  zoom: number,
  tileSize = DEFAULT_TILE_SIZE,
): Point {
  const size = worldSize(zoom, tileSize);
  const [mx, my] = mercatorProject(p);
  const half = Math.PI * EARTH_RADIUS;
  return [((mx + half) / (2 * half)) * size, ((half - my) / (2 * half)) * size];
}

/** Converts world pixels at a zoom level back to a position. */
export function worldPixelToLonLat(
  px: Readonly<Point>,
  zoom: number,
  tileSize = DEFAULT_TILE_SIZE,
): LonLat {
  const size = worldSize(zoom, tileSize);
  const half = Math.PI * EARTH_RADIUS;
  return mercatorUnproject([(px[0] / size) * 2 * half - half, half - (px[1] / size) * 2 * half]);
}

/** Ground metres covered by one screen pixel at a latitude and zoom level. */
export function metresPerPixel(lat: number, zoom: number, tileSize = DEFAULT_TILE_SIZE): number {
  return (Math.cos(lat * RAD) * 2 * Math.PI * EARTH_RADIUS) / worldSize(zoom, tileSize);
}

/** The zoom level at which one screen pixel covers the given ground metres at a latitude. */
export function zoomForMetresPerPixel(
  lat: number,
  metres: number,
  tileSize = DEFAULT_TILE_SIZE,
): number {
  return Math.log2((Math.cos(lat * RAD) * 2 * Math.PI * EARTH_RADIUS) / (metres * tileSize));
}
