// Downloading a region for offline use. One call fetches one "download" in the tile provider's
// sense: at most 3,000 tiles and 50 MB, at most four requests at once. A larger area takes
// several, and each is started by the user pressing a button; nothing here carries on by itself.
// Whatever was fetched is merged into the pack on disk before the call returns, so a download
// that is stopped, or cut off, can be picked up later from where it got to.

import { signal } from '@preact/signals';
import { tileFromId } from '@talcmap/core';
import { gzipSync } from 'fflate';
import type { FetchedTile } from '../../../platform/index.js';
import { DOWNLOAD_LIMITS, demProfile, demSetting } from '../config.js';
import { COMPRESSION, TILE_TYPE, contentKey } from '../pmtiles/format.js';
import type { TileInput } from '../pmtiles/format.js';
import {
  createGate,
  fetchTile,
  isAbort,
  sleep,
  tileUrl,
  vectorEndpoint,
} from '../tiles/network.js';
import { networkAllowed, setNetworkLimiter } from '../tiles/resolver.js';
import type { VectorEndpoint } from '../tiles/network.js';
import { archiveTileIds, mergeArchive } from './archive.js';
import { newPackId, packsChanged, saveManifest } from './library.js';
import type { PlaceEntry, PlaceIndex } from './places.js';
import { extractPlaces, mergePlaces } from './places.js';
import type { DownloadLimits, PackRequest, PlannedTile } from './plan.js';
import {
  BASEMAP_TILE_BYTES,
  DEM_TILE_BYTES,
  DownloadBudget,
  downloadsNeeded,
  planTiles,
} from './plan.js';
import { packStore, requestPersistence } from './store.js';
import type { PackManifest, TileLayer } from './types.js';
import { MANIFEST_VERSION, PACK_FILES, readManifest } from './types.js';

/** Where a download has got to, for the UI. */
export interface DownloadState {
  /** The pack being filled. */
  packId: string;
  /** Its name. */
  name: string;
  /**
   * `running` while tiles are being fetched, `saving` while they are written, `waiting` when this
   * download is finished and the area needs another, `done` when the pack is complete, `failed`
   * when nothing could be saved.
   */
  phase: 'running' | 'saving' | 'waiting' | 'done' | 'failed';
  /** Tiles the whole area needs. */
  total: number;
  /** Tiles held so far, counting those the servers had nothing for. */
  have: number;
  /** Requests sent in this download. */
  requests: number;
  /** Bytes received in this download. */
  bytes: number;
  /** Tiles this download set out to fetch. */
  target: number;
  /** Tiles this download has fetched. */
  fetched: number;
  /** Tiles that failed after retries; the next download tries them again. */
  failed: number;
  /** Further downloads the area will need after this one, as an estimate. */
  downloadsLeft: number;
  /** What went wrong, when something did. */
  message?: string;
}

/** The download in progress or just finished; null when there is none. */
export const download = signal<DownloadState | null>(null);

let running: AbortController | null = null;

/** True while tiles are being fetched or written. */
export function downloadRunning(): boolean {
  return running !== null;
}

/** Stops the download in progress. What it has fetched is kept. */
export function stopDownload(): void {
  running?.abort();
}

/** Clears a finished download from the UI. */
export function dismissDownload(): void {
  if (!running) download.value = null;
}

/** Things tests replace. */
export interface DownloadSeams {
  /** Fetches a tile. */
  fetcher?: (url: string, signal?: AbortSignal) => Promise<FetchedTile>;
  /** The limits to keep to. */
  limits?: DownloadLimits;
  /** The vector endpoint, instead of fetching the TileJSON. */
  endpoint?: VectorEndpoint;
  /** First pause after a failure, in milliseconds. */
  backoff?: number;
  /** Tiles a request may be tried. */
  attempts?: number;
}

async function readJson(folder: string, name: string): Promise<unknown> {
  const blob = await packStore().read(folder, name);
  if (!blob) return null;
  try {
    return JSON.parse(await blob.text()) as unknown;
  } catch {
    return null;
  }
}

function estimateBytes(tiles: readonly PlannedTile[]): number {
  let bytes = 0;
  for (const t of tiles) {
    bytes += t.layer === 'dem' ? DEM_TILE_BYTES : (BASEMAP_TILE_BYTES[t.z] ?? 14_000);
  }
  return bytes;
}

/** The request a manifest records. */
export function requestOf(manifest: PackManifest): PackRequest | null {
  if (!manifest.plan) return null;
  return {
    bounds: manifest.bounds,
    basemapMaxZoom: manifest.plan.basemapMaxZoom,
    demMaxZoom: manifest.plan.demMaxZoom,
  };
}

/** Tiles a pack still lacks, in fetch order, with the totals. */
export async function missingTiles(
  manifest: PackManifest,
): Promise<{ missing: PlannedTile[]; total: number }> {
  const request = requestOf(manifest);
  if (!request) return { missing: [], total: 0 };
  const store = packStore();
  const have: Record<TileLayer, Set<number>> = {
    basemap: await archiveTileIds(await store.read(manifest.id, PACK_FILES.basemap)),
    dem: await archiveTileIds(await store.read(manifest.id, PACK_FILES.dem)),
  };
  for (const id of manifest.plan?.empty?.basemap ?? []) have.basemap.add(id);
  for (const id of manifest.plan?.empty?.dem ?? []) have.dem.add(id);
  const plan = planTiles(request);
  return { missing: plan.filter((t) => !have[t.layer].has(t.id)), total: plan.length };
}

/**
 * Starts a new pack for an area and runs its first download. Call only from a user's action.
 * Resolves with the pack's id once that download has been saved.
 */
export async function startDownload(
  name: string,
  request: PackRequest,
  seams: DownloadSeams = {},
): Promise<string> {
  if (running) throw new Error('A download is already running.');
  const clean = name.trim().slice(0, 60) || 'Offline map';
  const manifest: PackManifest = {
    v: MANIFEST_VERSION,
    id: newPackId(clean),
    name: clean,
    kind: 'region',
    bounds: request.bounds,
    created: new Date().toISOString(),
    complete: false,
    plan: { basemapMaxZoom: request.basemapMaxZoom, demMaxZoom: request.demMaxZoom },
  };
  void requestPersistence();
  await saveManifest(manifest);
  await runDownload(manifest, seams);
  return manifest.id;
}

/** Runs the next download for an unfinished pack. Call only from a user's action. */
export async function continueDownload(packId: string, seams: DownloadSeams = {}): Promise<void> {
  if (running) throw new Error('A download is already running.');
  const manifest = readManifest(await readJson(packId, PACK_FILES.manifest));
  if (!manifest) throw new Error('That offline map is no longer there.');
  await runDownload(manifest, seams);
}

interface Queued extends PlannedTile {
  tries: number;
}

async function runDownload(manifest: PackManifest, seams: DownloadSeams): Promise<void> {
  const abort = new AbortController();
  running = abort;
  const limits = seams.limits ?? DOWNLOAD_LIMITS;
  const budget = new DownloadBudget(limits);
  const state: DownloadState = {
    packId: manifest.id,
    name: manifest.name,
    phase: 'running',
    total: 0,
    have: 0,
    requests: 0,
    bytes: 0,
    target: 0,
    fetched: 0,
    failed: 0,
    downloadsLeft: 0,
  };
  const publish = (): void => {
    state.requests = budget.requests;
    state.bytes = budget.bytes;
    download.value = { ...state };
  };
  publish();
  const got: Record<TileLayer, Map<number, Uint8Array>> = { basemap: new Map(), dem: new Map() };
  const empty: Record<TileLayer, number[]> = { basemap: [], dem: [] };
  let endpoint: VectorEndpoint | null = null;
  const demTemplate = demSetting();
  const dem = demProfile(demTemplate);
  try {
    const { missing, total } = await missingTiles(manifest);
    state.total = total;
    state.have = total - missing.length;
    state.target = Math.min(missing.length, limits.tiles);
    publish();
    const vector = seams.endpoint ?? (await vectorEndpoint(abort.signal));
    endpoint = vector;
    const queue: Queued[] = missing.map((t) => ({ ...t, tries: 0 }));
    const attempts = seams.attempts ?? 3;
    const fetcher = seams.fetcher ?? fetchTile;
    // The map on screen takes its tiles through the same four slots while this runs, so the
    // app as a whole never has more than four requests out.
    const gate = createGate(limits.parallel);
    setNetworkLimiter(gate);
    let pauseUntil = 0;
    let lastPublish = 0;
    const tick = (): void => {
      const now = Date.now();
      if (now - lastPublish > 120) {
        lastPublish = now;
        publish();
      }
    };
    const worker = async (): Promise<void> => {
      for (;;) {
        if (abort.signal.aborted) return;
        const wait = pauseUntil - Date.now();
        if (wait > 0) {
          await sleep(wait, abort.signal).catch(() => undefined);
          continue;
        }
        if (!budget.canStart()) return;
        const item = queue.shift();
        if (!item) return;
        const url =
          item.layer === 'dem'
            ? tileUrl(demTemplate, item.z, item.x, item.y)
            : tileUrl(vector.template, item.z, item.x, item.y);
        budget.start();
        let counted = false;
        let retryAfter = 0;
        try {
          const tile = await gate(() => fetcher(url, abort.signal));
          budget.finish(tile.transferred ?? tile.bytes.length);
          counted = true;
          if (tile.status === 429 || tile.status >= 500) {
            retryAfter = (tile.retryAfter ?? 0) * 1000;
            throw new Error(`The map server answered ${tile.status}.`);
          }
          if (tile.status === 200 && tile.bytes.length) {
            got[item.layer].set(item.id, tile.bytes);
            state.fetched++;
            state.have++;
          } else if (tile.status === 200 || tile.status === 204 || tile.status === 404) {
            empty[item.layer].push(item.id);
            state.fetched++;
            state.have++;
          } else {
            state.failed++;
            state.message = `The map server answered ${tile.status}.`;
          }
        } catch (error) {
          if (!counted) budget.finish(0);
          if (isAbort(error) || abort.signal.aborted) return;
          item.tries++;
          if (item.tries < attempts) {
            queue.push(item);
            // Be polite: everyone waits, longer each time, and as long as the server asks.
            const base = (seams.backoff ?? 600) * 2 ** (item.tries - 1);
            const pause = Math.min(
              30_000,
              Math.max(retryAfter, base * (0.75 + Math.random() * 0.5)),
            );
            pauseUntil = Math.max(pauseUntil, Date.now() + pause);
          } else {
            state.failed++;
            state.message = error instanceof Error ? error.message : String(error);
          }
        }
        tick();
      }
    };
    await Promise.all(Array.from({ length: limits.parallel }, worker));
  } catch (error) {
    if (!isAbort(error)) state.message = error instanceof Error ? error.message : String(error);
  } finally {
    setNetworkLimiter(null);
  }

  // Save whatever arrived, even after a stop or a failure part-way.
  try {
    state.phase = 'saving';
    publish();
    const left = await savePart(manifest, got, empty, endpoint, { template: demTemplate, ...dem });
    state.total = left.total;
    state.have = left.total - left.missing.length;
    state.downloadsLeft = downloadsNeeded(left.missing.length, estimateBytes(left.missing), limits);
    if (left.missing.length === 0) {
      state.phase = 'done';
      delete state.message;
    } else if (state.have === 0 && !got.basemap.size && !got.dem.size) {
      // Nothing at all could be fetched: leave no empty pack behind.
      state.phase = 'failed';
      state.message ??= 'The map could not be downloaded.';
      await packStore().remove(manifest.id);
    } else {
      state.phase = 'waiting';
    }
  } catch (error) {
    state.phase = 'failed';
    state.message = error instanceof Error ? error.message : String(error);
  } finally {
    running = null;
    publish();
    // Drawn from the network, the map on screen already shows these tiles.
    await packsChanged(!networkAllowed());
  }
}

interface DemSource {
  template: string;
  name: string;
  attribution: string;
  tileSize: number;
  format: 'webp' | 'png';
}

/** Merges fetched tiles into the pack's files and writes its manifest. Returns what is left. */
async function savePart(
  manifest: PackManifest,
  got: Record<TileLayer, Map<number, Uint8Array>>,
  empty: Record<TileLayer, number[]>,
  endpoint: VectorEndpoint | null,
  dem: DemSource,
): Promise<{ missing: PlannedTile[]; total: number }> {
  const store = packStore();
  const next: PackManifest = { ...manifest };
  const plan = manifest.plan!;
  const nextEmpty = {
    basemap: [...(plan.empty?.basemap ?? []), ...empty.basemap],
    dem: [...(plan.empty?.dem ?? []), ...empty.dem],
  };

  if (got.basemap.size) {
    const added: TileInput[] = [];
    const places: PlaceEntry[][] = [];
    for (const [id, bytes] of got.basemap) {
      const tile = tileFromId(id);
      // Names are read from the deepest tiles, where every place has one.
      if (tile.z === plan.basemapMaxZoom) places.push(extractPlaces(bytes, tile.z, tile.x, tile.y));
      const packed = gzipSync(bytes, { level: 6 });
      added.push({ id, length: packed.length, key: contentKey(bytes), part: packed });
    }
    const attribution = endpoint?.attribution ?? manifest.basemap?.attribution ?? '';
    const built = await mergeArchive(await store.read(manifest.id, PACK_FILES.basemap), added, {
      tileType: TILE_TYPE.mvt,
      tileCompression: COMPRESSION.gzip,
      bounds: manifest.bounds,
      metadata: {
        name: manifest.name,
        description: 'Talcmap offline map',
        type: 'baselayer',
        format: 'pbf',
        attribution,
        ...(endpoint?.version ? { version: endpoint.version } : {}),
        ...(endpoint?.vectorLayers ? { vector_layers: endpoint.vectorLayers } : {}),
      },
    });
    await store.write(manifest.id, PACK_FILES.basemap, new Blob(built.parts));
    next.basemap = {
      file: PACK_FILES.basemap,
      format: 'mvt',
      schema: 'openmaptiles',
      minZoom: 0,
      maxZoom: plan.basemapMaxZoom,
      tiles: built.header.addressedTiles,
      bytes: built.size,
      source: endpoint?.template ?? manifest.basemap?.source ?? '',
      attribution,
      ...(endpoint?.version ? { version: endpoint.version } : {}),
    };
    const found = mergePlaces(...places);
    if (found.length || manifest.places) {
      const old = (await readJson(manifest.id, PACK_FILES.places)) as PlaceIndex | null;
      const index: PlaceIndex = { v: 1, places: mergePlaces(old?.places ?? [], found) };
      const blob = new Blob([JSON.stringify(index)], { type: 'application/json' });
      await store.write(manifest.id, PACK_FILES.places, blob);
      next.places = { file: PACK_FILES.places, count: index.places.length, bytes: blob.size };
    }
  }

  if (got.dem.size) {
    const added: TileInput[] = [];
    for (const [id, bytes] of got.dem) {
      added.push({
        id,
        length: bytes.length,
        key: contentKey(bytes),
        part: bytes as Uint8Array<ArrayBuffer>,
      });
    }
    const built = await mergeArchive(await store.read(manifest.id, PACK_FILES.dem), added, {
      tileType: dem.format === 'png' ? TILE_TYPE.png : TILE_TYPE.webp,
      tileCompression: COMPRESSION.none,
      bounds: manifest.bounds,
      metadata: {
        name: `${manifest.name} elevation`,
        description: 'Talcmap offline map: elevation',
        type: 'overlay',
        format: dem.format,
        encoding: 'terrarium',
        tileSize: dem.tileSize,
        attribution: dem.attribution,
      },
    });
    await store.write(manifest.id, PACK_FILES.dem, new Blob(built.parts));
    next.dem = {
      file: PACK_FILES.dem,
      format: dem.format,
      encoding: 'terrarium',
      tileSize: dem.tileSize,
      minZoom: 0,
      maxZoom: plan.demMaxZoom,
      tiles: built.header.addressedTiles,
      bytes: built.size,
      source: dem.template,
      attribution: dem.attribution,
    };
  }

  // Complete when every planned tile is either held or known to be empty.
  next.plan = { ...plan, empty: nextEmpty };
  const left = await missingTiles(next);
  if (left.missing.length === 0) {
    next.complete = true;
    next.plan = { basemapMaxZoom: plan.basemapMaxZoom, demMaxZoom: plan.demMaxZoom };
  }
  await saveManifest(next);
  return left;
}
