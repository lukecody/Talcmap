// The ground a board's plan covers, for fitting the view and for the picture of the map that
// goes into exports. Pure.

import type { Board, Bounds, LonLat } from '@talcmap/core';
import { isUnit, lonLatToWorldPixel, worldPixelToLonLat } from '@talcmap/core';

/** The whole world a Web Mercator map can show. */
export const WORLD: Bounds = [-180, -85.0511287798066, 180, 85.0511287798066];

/** The box around everything on a board, or null when it is empty. */
export function contentBounds(board: Board): Bounds | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const add = (p: unknown): void => {
    if (!Array.isArray(p) || typeof p[0] !== 'number' || typeof p[1] !== 'number') return;
    west = Math.min(west, p[0]);
    east = Math.max(east, p[0]);
    south = Math.min(south, p[1]);
    north = Math.max(north, p[1]);
  };
  for (const item of board.items) {
    if (isUnit(item)) Object.values(item.pos).forEach(add);
    const record = item as Record<string, unknown>;
    if (Array.isArray(record['pts'])) record['pts'].forEach(add);
    add(record['at']);
  }
  return Number.isFinite(west) ? [west, south, east, north] : null;
}

/** The box that holds two boxes. */
export function unionBounds(a: Readonly<Bounds>, b: Readonly<Bounds>): Bounds {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

/** True when a position is inside a box. */
export function inBounds(p: Readonly<LonLat>, b: Readonly<Bounds>): boolean {
  return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
}

/** The part two boxes share, or null when they do not meet. */
export function intersectBounds(a: Readonly<Bounds>, b: Readonly<Bounds>): Bounds | null {
  const out: Bounds = [
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.min(a[2], b[2]),
    Math.min(a[3], b[3]),
  ];
  return out[0] < out[2] && out[1] < out[3] ? out : null;
}

/**
 * A box grown for a picture: a margin all round (a fraction of its longer side), at least
 * `minMetres` on the ground each way, and widened or heightened until its shape on the map lies
 * between a square-ish 4:5 and a wide 2:1, so a plan along one road still fills a screen.
 */
export function frameBounds(bounds: Readonly<Bounds>, margin = 0.2, minMetres = 1500): Bounds {
  const a = lonLatToWorldPixel([bounds[0], bounds[3]], 0);
  const b = lonLatToWorldPixel([bounds[2], bounds[1]], 0);
  const cx = (a[0] + b[0]) / 2;
  const cy = (a[1] + b[1]) / 2;
  const lat = (bounds[1] + bounds[3]) / 2;
  // World pixels at zoom 0 per metre at this latitude.
  const perMetre = 512 / (2 * Math.PI * 6_378_137 * Math.cos((lat * Math.PI) / 180));
  const least = minMetres * perMetre;
  let w = Math.max(b[0] - a[0], 1e-9);
  let h = Math.max(b[1] - a[1], 1e-9);
  const pad = Math.max(w, h) * margin;
  w = Math.max(w + pad * 2, least);
  h = Math.max(h + pad * 2, least);
  if (w / h > 2) h = w / 2;
  if (w / h < 0.8) w = h * 0.8;
  const tl = worldPixelToLonLat([cx - w / 2, Math.max(0, cy - h / 2)], 0);
  const br = worldPixelToLonLat([cx + w / 2, Math.min(512, cy + h / 2)], 0);
  return [Math.max(-180, tl[0]), br[1], Math.min(180, br[0]), tl[1]];
}

/** Size of a box on the map, in world pixels at zoom 0 (512 across the world). */
export function mercatorSize(bounds: Readonly<Bounds>): { width: number; height: number } {
  const a = lonLatToWorldPixel([bounds[0], bounds[3]], 0);
  const b = lonLatToWorldPixel([bounds[2], bounds[1]], 0);
  return { width: Math.max(b[0] - a[0], 1e-12), height: Math.max(b[1] - a[1], 1e-12) };
}
