// Planning a region download: which tiles an area needs, about how big they are, and the budget
// that keeps each download inside what the tile provider allows. Pure.
//
// OpenFreeMap's terms (24 Nov 2026) allow saving tiles for offline use when each download is at
// most 3,000 tiles and at most 50 MB, made with at most 4 parallel requests, and say a larger
// area "can be saved as several separate downloads, each started by the user and each within
// these limits". The elevation host publishes no limits, so the same ones cover both.

import type { Bounds } from '@talcmap/core';
import { countTiles, tileId, tileRange, tileRangeCount } from '@talcmap/core';
import { DOWNLOAD_LIMITS } from '../config.js';
import type { TileLayer } from './types.js';

/** What the user asked to download. */
export interface PackRequest {
  /** The ground wanted. */
  bounds: Bounds;
  /** Deepest base map zoom: 14 for full detail, 13 for a lighter pack. */
  basemapMaxZoom: number;
  /** Deepest elevation zoom; -1 for none. */
  demMaxZoom: number;
}

/** One tile to fetch. */
export interface PlannedTile {
  /** Which pyramid. */
  layer: TileLayer;
  /** Zoom. */
  z: number;
  /** Column. */
  x: number;
  /** Row. */
  y: number;
  /** PMTiles tile id. */
  id: number;
}

/** Zooms up to this one are fetched first, whole; deeper ones follow one block at a time. */
export const OVERVIEW_ZOOM = 10;
/** Detail is fetched in blocks one tile of this zoom wide, so a part-done pack has no holes. */
export const BLOCK_ZOOM = 11;
/** The most tiles one pack may hold: about twenty downloads. */
export const MAX_PACK_TILES = 60_000;

function push(out: PlannedTile[], layer: TileLayer, bounds: Readonly<Bounds>, z: number): void {
  const r = tileRange(bounds, z);
  for (let y = r.minY; y <= r.maxY; y++) {
    for (let x = r.minX; x <= r.maxX; x++) out.push({ layer, z, x, y, id: tileId(z, x, y) });
  }
}

/**
 * Every tile a request needs, in the order to fetch them: the overview zooms of both layers
 * first (few tiles, and the map works at once), then the detail block by block, west to east
 * and north to south, base map and elevation together.
 */
export function planTiles(request: PackRequest): PlannedTile[] {
  const out: PlannedTile[] = [];
  const { bounds, basemapMaxZoom, demMaxZoom } = request;
  for (let z = 0; z <= Math.min(OVERVIEW_ZOOM, basemapMaxZoom); z++)
    push(out, 'basemap', bounds, z);
  for (let z = 0; z <= Math.min(OVERVIEW_ZOOM, demMaxZoom); z++) push(out, 'dem', bounds, z);
  if (basemapMaxZoom <= OVERVIEW_ZOOM && demMaxZoom <= OVERVIEW_ZOOM) return out;
  const blocks = tileRange(bounds, BLOCK_ZOOM);
  for (let by = blocks.minY; by <= blocks.maxY; by++) {
    for (let bx = blocks.minX; bx <= blocks.maxX; bx++) {
      const inBlock = (layer: TileLayer, z: number): void => {
        const r = tileRange(bounds, z);
        const scale = 2 ** (z - BLOCK_ZOOM);
        const x0 = Math.max(r.minX, bx * scale);
        const x1 = Math.min(r.maxX, (bx + 1) * scale - 1);
        const y0 = Math.max(r.minY, by * scale);
        const y1 = Math.min(r.maxY, (by + 1) * scale - 1);
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) out.push({ layer, z, x, y, id: tileId(z, x, y) });
        }
      };
      for (let z = OVERVIEW_ZOOM + 1; z <= basemapMaxZoom; z++) inBlock('basemap', z);
      for (let z = OVERVIEW_ZOOM + 1; z <= demMaxZoom; z++) inBlock('dem', z);
    }
  }
  return out;
}

/**
 * Typical bytes on the wire for one base map tile at each zoom (OpenFreeMap, countryside with
 * towns; measured December 2026). Cities run about twice this at zooms 12 to 14.
 */
export const BASEMAP_TILE_BYTES: readonly number[] = [
  50_000, 80_000, 100_000, 120_000, 140_000, 160_000, 170_000, 175_000, 170_000, 130_000, 90_000,
  50_000, 25_000, 16_000, 14_000,
];
/** Typical bytes for one 512 px elevation tile (Mapterhorn WebP). */
export const DEM_TILE_BYTES = 70_000;

/** Counts and sizes for one layer of a request. */
export interface LayerEstimate {
  /** Tiles to fetch. */
  tiles: number;
  /** Estimated bytes. */
  bytes: number;
  /** Deepest zoom. */
  maxZoom: number;
}

/** What a request will cost. */
export interface PackEstimate {
  /** The base map. */
  basemap: LayerEstimate;
  /** Elevation; null when the request has none. */
  dem: LayerEstimate | null;
  /** Tiles in all. */
  tiles: number;
  /** Estimated bytes in all. */
  bytes: number;
  /** Separate downloads needed to stay inside the provider's limits. */
  downloads: number;
  /** True when the area is too large to offer. */
  tooLarge: boolean;
}

/** Downloads needed for a number of tiles and bytes, each inside the limits. */
export function downloadsNeeded(
  tiles: number,
  bytes: number,
  limits: DownloadLimits = DOWNLOAD_LIMITS,
): number {
  if (tiles <= 0) return 0;
  const usable = limits.bytes - limits.parallel * requestReserve(limits);
  return Math.max(Math.ceil(tiles / limits.tiles), Math.ceil(bytes / Math.max(usable, 1)), 1);
}

/** Tile counts and size estimates for a request. */
export function estimatePack(request: PackRequest): PackEstimate {
  const basemap: LayerEstimate = { tiles: 0, bytes: 0, maxZoom: request.basemapMaxZoom };
  for (let z = 0; z <= request.basemapMaxZoom; z++) {
    const n = tileRangeCount(tileRange(request.bounds, z));
    basemap.tiles += n;
    basemap.bytes += n * (BASEMAP_TILE_BYTES[z] ?? 14_000);
  }
  let dem: LayerEstimate | null = null;
  if (request.demMaxZoom >= 0) {
    const tiles = countTiles(request.bounds, 0, request.demMaxZoom);
    dem = { tiles, bytes: tiles * DEM_TILE_BYTES, maxZoom: request.demMaxZoom };
  }
  const tiles = basemap.tiles + (dem?.tiles ?? 0);
  const bytes = basemap.bytes + (dem?.bytes ?? 0);
  return {
    basemap,
    dem,
    tiles,
    bytes,
    downloads: downloadsNeeded(tiles, bytes),
    tooLarge: tiles > MAX_PACK_TILES,
  };
}

/** The limits one download must stay inside. */
export interface DownloadLimits {
  /** Most tiles (requests) in one download. */
  tiles: number;
  /** Most bytes in one download. */
  bytes: number;
  /** Most requests in flight at once. */
  parallel: number;
  /** Bytes set aside for each request in flight, whose size is not known yet. */
  reserve?: number;
}

/** Bytes kept back for a request whose answer has not arrived: no tile is this big. */
export function requestReserve(limits: DownloadLimits): number {
  return limits.reserve ?? Math.min(1_500_000, Math.floor(limits.bytes / (limits.parallel * 4)));
}

/**
 * Keeps one download inside the limits. Every request sent counts as a tile, retries and empty
 * answers included. A request starts only if, were it and everything in flight to come back as
 * large as a tile can be, the byte limit would still hold; so the limit is never crossed, at the
 * price of stopping a little short of it.
 */
export class DownloadBudget {
  /** Requests sent. */
  requests = 0;
  /** Bytes received. */
  bytes = 0;
  /** Requests waiting for an answer. */
  inFlight = 0;
  private readonly reserve: number;

  constructor(readonly limits: DownloadLimits = DOWNLOAD_LIMITS) {
    this.reserve = requestReserve(limits);
  }

  /** True when another request may start now. */
  canStart(): boolean {
    return (
      this.inFlight < this.limits.parallel &&
      this.requests < this.limits.tiles &&
      this.bytes + (this.inFlight + 1) * this.reserve <= this.limits.bytes
    );
  }

  /** True when no further request can ever start in this download. */
  get spent(): boolean {
    return this.requests >= this.limits.tiles || this.bytes + this.reserve > this.limits.bytes;
  }

  /** Records a request going out. */
  start(): void {
    this.requests++;
    this.inFlight++;
  }

  /** Records an answer (or a failure, with 0 bytes). */
  finish(bytes: number): void {
    this.inFlight--;
    this.bytes += Math.max(0, bytes);
  }
}
