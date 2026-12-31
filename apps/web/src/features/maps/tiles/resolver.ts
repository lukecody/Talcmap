// The one place a map tile comes from, for vector tiles and elevation alike. Installed packs are
// looked in first; the network is used only when the device is online and the user has not asked
// for offline maps only. MapLibre, the contour generator, the elevation service and the snapshot
// renderer all go through here, so they always agree about what is available.

import { tileTouches } from '@talcmap/core';
import { demProfile, demSetting, offlineOnly } from '../config.js';
import type { OpenPack } from '../packs/library.js';
import type { TileLayer } from '../packs/types.js';
import { openPacks } from '../packs/library.js';
import { archiveTile } from '../pmtiles/reader.js';
import type { Gate } from './network.js';
import { deviceOffline, fetchTileWithRetry, isAbort, tileUrl, vectorEndpoint } from './network.js';

export type { TileLayer };

/** A tile that was found. */
export interface ResolvedTile {
  /** The tile, decompressed. Null for a tile known to have nothing in it (open sea). */
  bytes: Uint8Array | null;
  /** Where it came from. */
  from: 'pack' | 'network';
  /** Id of the pack, when it came from one. */
  pack?: string;
}

/**
 * Thrown when a tile cannot be had: no pack holds it and the network is off or failed. It
 * carries `status: 404`, which MapLibre and the contour generator both read as "draw this from a
 * shallower tile instead", so a pack that stops at zoom 13 still shows at zoom 16.
 */
export class TileUnavailable extends Error {
  /** Always 404. */
  readonly status = 404;
  constructor(layer: TileLayer, z: number, x: number, y: number) {
    super(`No ${layer} tile ${z}/${x}/${y}`);
    this.name = 'TileUnavailable';
  }
}

/** Counts of where tiles have come from since the app started, for the status line and tests. */
export const tileStats = { pack: 0, network: 0, unavailable: 0 };

/** How a pack can answer for one tile. */
type PackAnswer = { bytes: Uint8Array } | 'empty' | 'none';

function serves(pack: OpenPack, layer: TileLayer): boolean {
  if (layer === 'dem') return !!pack.dem && !!pack.manifest.dem;
  // Only tiles in the schema the topographic style draws are pooled; other imported maps are
  // shown by themselves (see provider.ts).
  return !!pack.basemap && pack.manifest.basemap?.schema === 'openmaptiles';
}

async function fromPack(
  pack: OpenPack,
  layer: TileLayer,
  z: number,
  x: number,
  y: number,
  signal?: AbortSignal,
): Promise<PackAnswer> {
  const info = layer === 'dem' ? pack.manifest.dem : pack.manifest.basemap;
  const archive = layer === 'dem' ? pack.dem : pack.basemap;
  if (!info || !archive || z < info.minZoom || z > info.maxZoom) return 'none';
  if (!tileTouches({ z, x, y }, pack.manifest.bounds)) return 'none';
  const bytes = await archiveTile(archive, z, x, y, signal);
  if (bytes?.length) return { bytes };
  // A finished download fetched every tile that touches its box, so a gap is a tile the server
  // had nothing for. An unfinished one, or a file made elsewhere, simply may not have it.
  return pack.manifest.complete && pack.manifest.kind === 'region' ? 'empty' : 'none';
}

/** True when tiles may be fetched from the network now. */
export function networkAllowed(): boolean {
  return !offlineOnly() && !deviceOffline();
}

/** While a pack download is running, map viewing shares its four request slots. */
let limiter: Gate | null = null;

/** Makes every network tile fetch wait its turn in `limit` (or stops doing so, with null). */
export function setNetworkLimiter(limit: Gate | null): void {
  limiter = limit;
}

async function fromNetwork(
  layer: TileLayer,
  z: number,
  x: number,
  y: number,
  signal?: AbortSignal,
): Promise<Uint8Array | null> {
  let url: string;
  if (layer === 'dem') {
    const template = demSetting();
    if (z > demProfile(template).maxZoom) throw new TileUnavailable(layer, z, x, y);
    url = tileUrl(template, z, x, y);
  } else {
    const endpoint = await vectorEndpoint(signal);
    if (z > endpoint.maxZoom || z < endpoint.minZoom) throw new TileUnavailable(layer, z, x, y);
    url = tileUrl(endpoint.template, z, x, y);
  }
  const get = (): ReturnType<typeof fetchTileWithRetry> =>
    fetchTileWithRetry(url, { attempts: 2, ...(signal ? { signal } : {}) });
  const tile = await (limiter ? limiter(get) : get());
  if (tile.status === 200 && tile.bytes.length) return tile.bytes;
  if (tile.status === 200 || tile.status === 204 || tile.status === 404) return null;
  throw new Error(`The map server answered ${tile.status}.`);
}

/**
 * Finds a tile. Resolves with its bytes (or null bytes for a tile known to be empty); rejects
 * with {@link TileUnavailable} when it cannot be had, or with an abort error when cancelled.
 */
export async function resolveTile(
  layer: TileLayer,
  z: number,
  x: number,
  y: number,
  signal?: AbortSignal,
): Promise<ResolvedTile> {
  let empty: string | null = null;
  for (const pack of openPacks()) {
    if (!serves(pack, layer)) continue;
    let answer: PackAnswer;
    try {
      answer = await fromPack(pack, layer, z, x, y, signal);
    } catch (error) {
      if (isAbort(error)) throw error;
      continue;
    }
    if (answer === 'none') continue;
    if (answer === 'empty') {
      empty ??= pack.manifest.id;
      continue;
    }
    tileStats.pack++;
    return { bytes: answer.bytes, from: 'pack', pack: pack.manifest.id };
  }
  if (empty) {
    tileStats.pack++;
    return { bytes: null, from: 'pack', pack: empty };
  }
  if (networkAllowed()) {
    try {
      const bytes = await fromNetwork(layer, z, x, y, signal);
      tileStats.network++;
      return { bytes, from: 'network' };
    } catch (error) {
      if (isAbort(error)) throw error;
      // Fall through: the tile is unavailable for now.
    }
  }
  tileStats.unavailable++;
  throw new TileUnavailable(layer, z, x, y);
}
