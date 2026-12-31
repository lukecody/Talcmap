// The MapLibre side of the tile resolver: one custom protocol, `talc://`, that every source in a
// real-map style uses, and the contour generator fed from the same elevation tiles.
//
//   talc://basemap/{z}/{x}/{y}      vector tiles through the resolver
//   talc://dem/{z}/{x}/{y}          elevation tiles through the resolver
//   talc://pack/<id>/{z}/{x}/{y}    tiles of one imported map, whatever its schema
//   talc://sprite/topo[.json|.png]  the style's few icons, drawn in code
//
// This module imports MapLibre, so it is loaded only when a real-world map is first opened.

import { AJAXError, addProtocol } from 'maplibre-gl';
import type { AddProtocolResponseData, GetResourceResponse, RequestParameters } from 'maplibre-gl';
import mlcontour from 'maplibre-contour';
import { demProfile, demSetting } from '../config.js';
import { openPack } from '../packs/library.js';
import { archiveTile } from '../pmtiles/reader.js';
import { spriteImage, spriteIndex } from '../style/sprite.js';
import type { TileLayer } from './resolver.js';
import { resolveTile } from './resolver.js';

/** The protocol name. */
export const PROTOCOL = 'talc';

/** Tile addresses for a style. */
export const TILE_URLS = {
  basemap: `${PROTOCOL}://basemap/{z}/{x}/{y}`,
  dem: `${PROTOCOL}://dem/{z}/{x}/{y}`,
  sprite: `${PROTOCOL}://sprite/topo`,
  pack: (id: string): string => `${PROTOCOL}://pack/${id}/{z}/{x}/{y}`,
} as const;

function notFound(url: string): AJAXError {
  return new AJAXError(404, 'Not Found', url, new Blob());
}

function exact(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function load(
  params: RequestParameters,
  abort: AbortController,
): Promise<GetResourceResponse<AddProtocolResponseData>> {
  const url = params.url;
  const tile = /^talc:\/\/(basemap|dem)\/(\d+)\/(\d+)\/(\d+)/.exec(url);
  if (tile) {
    const layer = tile[1] as TileLayer;
    try {
      const found = await resolveTile(
        layer,
        Number(tile[2]),
        Number(tile[3]),
        Number(tile[4]),
        abort.signal,
      );
      if (found.bytes) return { data: exact(found.bytes) };
      // Nothing there. A vector tile may be empty; a picture may not, so elevation falls back.
      if (layer === 'basemap') return { data: new ArrayBuffer(0) };
      throw notFound(url);
    } catch (error) {
      if ((error as { status?: number }).status === 404) throw notFound(url);
      throw error;
    }
  }
  const own = /^talc:\/\/pack\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/.exec(url);
  if (own) {
    const archive = openPack(own[1]!)?.basemap;
    const bytes = archive
      ? await archiveTile(archive, Number(own[2]), Number(own[3]), Number(own[4]), abort.signal)
      : null;
    if (!bytes?.length) throw notFound(url);
    return { data: exact(bytes) };
  }
  if (url.startsWith(`${PROTOCOL}://sprite/`)) {
    const ratio = url.includes('@2x') ? 2 : 1;
    if (url.endsWith('.json')) return { data: spriteIndex(ratio) };
    return { data: await spriteImage(ratio) };
  }
  throw notFound(url);
}

type ContourSource = InstanceType<typeof mlcontour.DemSource>;
let contours: ContourSource | null = null;
let installed = false;

function demManager(): ContourSource['manager'] {
  const profile = demProfile(demSetting());
  return new mlcontour.LocalDemManager({
    demUrlPattern: TILE_URLS.dem,
    cacheSize: 80,
    encoding: 'terrarium',
    maxzoom: profile.maxZoom,
    minzoom: 0,
    // Where the deep tile is missing (a pack that stops early), use the next one up.
    sparse: true,
    timeoutMs: 20_000,
    async getTile(url, abort) {
      const m = /(\d+)\/(\d+)\/(\d+)$/.exec(url);
      if (!m) throw Object.assign(new Error('Bad elevation tile address'), { status: 404 });
      const found = await resolveTile(
        'dem',
        Number(m[1]),
        Number(m[2]),
        Number(m[3]),
        abort.signal,
      );
      if (!found.bytes) throw Object.assign(new Error('No elevation tile'), { status: 404 });
      return { data: new Blob([found.bytes as Uint8Array<ArrayBuffer>]) };
    },
  });
}

/** Registers the protocol and the contour generator with MapLibre. Safe to call again. */
export function installProtocol(): void {
  if (installed) return;
  installed = true;
  addProtocol(PROTOCOL, load);
  contours = new mlcontour.DemSource({
    url: TILE_URLS.dem,
    id: 'talc-contour',
    encoding: 'terrarium',
    maxzoom: demProfile(demSetting()).maxZoom,
    worker: false,
  });
  contours.manager = demManager();
  contours.setupMaplibre({ addProtocol });
}

/** Drops cached elevation and contour tiles (after packs or settings change). */
export function resetContours(): void {
  if (contours) contours.manager = demManager();
}

/** Contour interval by zoom as `[minor, index]` metres. Heights are always metres. */
export const CONTOUR_INTERVALS: Record<number, [number, number]> = {
  8: [200, 1000],
  10: [100, 500],
  11: [50, 250],
  12: [20, 100],
  14: [10, 50],
};

/** The tile address of the generated contour lines (a vector source, layer `contours`). */
export function contourTiles(): string {
  installProtocol();
  return contours!.contourProtocolUrl({
    thresholds: CONTOUR_INTERVALS,
    elevationKey: 'ele',
    levelKey: 'level',
    contourLayer: 'contours',
    multiplier: 1,
    // Each contour tile is cut from the elevation tile of the same zoom: the full detail.
    overzoom: 0,
  });
}
