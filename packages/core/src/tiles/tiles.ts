// Map tile arithmetic for the Web Mercator pyramid ("slippy map" tiles): which tile holds a
// position, the ground a tile covers, the tiles that cover a box, and the Hilbert tile ids the
// PMTiles format orders its archive by. Pure numbers; nothing here fetches or decodes a tile.

import { MERCATOR_MAX_LAT } from '../geo/mercator.js';
import type { Bounds, LonLat, Point } from '../geo/types.js';

/** One tile of the pyramid: zoom level, column from the west, row from the north. */
export interface TileCoord {
  /** Zoom level. Level 0 is the whole world in one tile. */
  z: number;
  /** Column, 0 at longitude -180. */
  x: number;
  /** Row, 0 at the top of the map (about 85 degrees north). */
  y: number;
}

/** A block of tiles at one zoom level, edges included. */
export interface TileRange {
  /** Zoom level. */
  z: number;
  /** First column. */
  minX: number;
  /** First row. */
  minY: number;
  /** Last column. */
  maxX: number;
  /** Last row. */
  maxY: number;
}

/** The deepest zoom a tile id can address without losing whole-number precision. */
export const MAX_TILE_ZOOM = 26;

const RAD = Math.PI / 180;

/**
 * A position in tile units at a zoom level: the whole part is the tile's column and row, the
 * fraction is how far across and down that tile the position lies.
 */
export function lonLatToTilePoint(p: Readonly<LonLat>, z: number): Point {
  const n = 2 ** z;
  const lat = Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, p[1]));
  const x = ((p[0] + 180) / 360) * n;
  const y = ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * n;
  return [x, y];
}

/** The position at a point given in tile units (the inverse of {@link lonLatToTilePoint}). */
export function tilePointToLonLat(xy: Readonly<Point>, z: number): LonLat {
  const n = 2 ** z;
  const lon = (xy[0] / n) * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * xy[1]) / n))) / RAD;
  return [lon, lat];
}

/** The tile that holds a position at a zoom level. */
export function tileAt(p: Readonly<LonLat>, z: number): TileCoord {
  const n = 2 ** z;
  const [x, y] = lonLatToTilePoint(p, z);
  return {
    z,
    x: Math.min(n - 1, Math.max(0, Math.floor(x))),
    y: Math.min(n - 1, Math.max(0, Math.floor(y))),
  };
}

/** The ground a tile covers, as `[west, south, east, north]`. */
export function tileBounds(tile: Readonly<TileCoord>): Bounds {
  const nw = tilePointToLonLat([tile.x, tile.y], tile.z);
  const se = tilePointToLonLat([tile.x + 1, tile.y + 1], tile.z);
  return [nw[0], se[1], se[0], nw[1]];
}

/** The ancestor of a tile `levels` zoom levels up (its parent by default). */
export function parentTile(tile: Readonly<TileCoord>, levels = 1): TileCoord {
  const up = Math.min(levels, tile.z);
  const div = 2 ** up;
  return { z: tile.z - up, x: Math.floor(tile.x / div), y: Math.floor(tile.y / div) };
}

/**
 * The block of tiles at one zoom level that covers a box. A box edge lying exactly on a tile edge
 * does not pull in the tile beyond it.
 */
export function tileRange(bounds: Readonly<Bounds>, z: number): TileRange {
  const n = 2 ** z;
  const [x0, y0] = lonLatToTilePoint([bounds[0], bounds[3]], z);
  const [x1, y1] = lonLatToTilePoint([bounds[2], bounds[1]], z);
  const clamp = (v: number): number => Math.min(n - 1, Math.max(0, v));
  const last = (v: number, first: number): number =>
    Math.max(first, clamp(Math.ceil(v - 1e-9) - 1));
  const minX = clamp(Math.floor(x0 + 1e-9));
  const minY = clamp(Math.floor(y0 + 1e-9));
  return { z, minX, minY, maxX: last(x1, minX), maxY: last(y1, minY) };
}

/** How many tiles a range holds. */
export function tileRangeCount(range: Readonly<TileRange>): number {
  return (range.maxX - range.minX + 1) * (range.maxY - range.minY + 1);
}

/** How many tiles cover a box over a span of zoom levels, both ends included. */
export function countTiles(bounds: Readonly<Bounds>, minZoom: number, maxZoom: number): number {
  let total = 0;
  for (let z = minZoom; z <= maxZoom; z++) total += tileRangeCount(tileRange(bounds, z));
  return total;
}

/** Every tile covering a box over a span of zoom levels, lowest zoom first, row by row. */
export function tilesInBounds(
  bounds: Readonly<Bounds>,
  minZoom: number,
  maxZoom: number,
): TileCoord[] {
  const out: TileCoord[] = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const r = tileRange(bounds, z);
    for (let y = r.minY; y <= r.maxY; y++) {
      for (let x = r.minX; x <= r.maxX; x++) out.push({ z, x, y });
    }
  }
  return out;
}

/** True when a tile's ground overlaps a box. */
export function tileTouches(tile: Readonly<TileCoord>, bounds: Readonly<Bounds>): boolean {
  const r = tileRange(bounds, tile.z);
  return tile.x >= r.minX && tile.x <= r.maxX && tile.y >= r.minY && tile.y <= r.maxY;
}

/** Tiles in every zoom level below `z`: the id of the first tile at zoom `z`. */
function zoomBase(z: number): number {
  return (4 ** z - 1) / 3;
}

/**
 * The PMTiles tile id: tiles numbered along a Hilbert curve, zoom level by zoom level, so tiles
 * that are neighbours on the ground are neighbours in the archive.
 */
export function tileId(z: number, x: number, y: number): number {
  if (!Number.isInteger(z) || z < 0 || z > MAX_TILE_ZOOM) {
    throw new RangeError(`Tile zoom ${z} is outside 0 to ${MAX_TILE_ZOOM}`);
  }
  const n = 2 ** z;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) {
    throw new RangeError(`Tile ${z}/${x}/${y} is outside its zoom level`);
  }
  let id = zoomBase(z);
  let tx = x;
  let ty = y;
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = tx >= s ? 1 : 0;
    const ry = ty >= s ? 1 : 0;
    id += s * s * ((3 * rx) ^ ry);
    tx -= rx * s;
    ty -= ry * s;
    if (ry === 0) {
      if (rx === 1) {
        tx = s - 1 - tx;
        ty = s - 1 - ty;
      }
      const t = tx;
      tx = ty;
      ty = t;
    }
  }
  return id;
}

/** The tile a PMTiles tile id names (the inverse of {@link tileId}). */
export function tileFromId(id: number): TileCoord {
  if (!Number.isInteger(id) || id < 0) throw new RangeError(`${id} is not a tile id`);
  let z = 0;
  while (z < MAX_TILE_ZOOM && zoomBase(z + 1) <= id) z++;
  if (zoomBase(z + 1) <= id) throw new RangeError(`Tile id ${id} is beyond zoom ${MAX_TILE_ZOOM}`);
  let t = id - zoomBase(z);
  const n = 2 ** z;
  let x = 0;
  let y = 0;
  for (let s = 1; s < n; s *= 2) {
    const quad = t % 4;
    const rx = quad >> 1;
    const ry = (quad ^ rx) & 1;
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      const swap = x;
      x = y;
      y = swap;
    }
    x += s * rx;
    y += s * ry;
    t = Math.floor(t / 4);
  }
  return { z, x, y };
}
