// The `world` basemap: the real world, drawn with Talcmap's topographic style from tiles the
// resolver finds (installed packs first, then the network when that is allowed), or with an
// imported map's own style. Everything that needs MapLibre is loaded when a world board is first
// opened, so the feature costs nothing until then.

import { applyStyle } from './style/variants.js';
import { cities } from './cities.js';
import { computed, effect } from '@preact/signals';
import type { Basemap, Board, Bounds, ElevationService, LonLat } from '@talcmap/core';
import { demElevation, lonLatToWorldPixel, worldPixelToLonLat } from '@talcmap/core';
import type { StyleSpecification } from 'maplibre-gl';
import { registerBasemapProvider } from '../../map/basemaps.js';
import type { BasemapInstance, PlaceResult, SnapshotRequest } from '../../map/basemaps.js';
import { basemap as openBasemapSignal, liveMap, projection } from '../../map/view.js';
import { committedBoard } from '../../state/board.js';
import { setting } from '../../state/settings.js';
import {
  SETTINGS,
  demProfile,
  demSetting,
  offlineOnly,
  topoCredit,
  vectorProviderName,
} from './config.js';
import { WORLD, contentBounds, frameBounds, inBounds, mercatorSize } from './extent.js';
import type { OpenPack } from './packs/library.js';
import {
  loadPacks,
  openPack,
  packPlaces,
  packs,
  packsRevision,
  redrawRevision,
} from './packs/library.js';
import { PLACE_WORDS, PLACE_ZOOM, searchPlaces } from './packs/places.js';
import type { PlaceEntry } from './packs/places.js';
import { vectorLayerIds } from './packs/schema.js';
import type { PackManifest } from './packs/types.js';
import { online } from './state.js';
import { clearDemCache, demTile } from './tiles/dem.js';
import { resetEndpoints } from './tiles/network.js';

/** `basemap.style` for a board drawn with an imported map: `pack:<id>`. */
export const PACK_STYLE = 'pack:';

/** Closest zoom offered on a real map: about a quarter of a metre to the pixel in Britain. */
export const WORLD_MAX_ZOOM = 19;

/** What a new, empty real-map board shows: the inhabited world. */
const HOME: Bounds = [-150, -52, 170, 72];

/** What a world board is drawn with: the topographic style, or one imported map. */
export type ActiveMap = { kind: 'topo' } | { kind: 'pack'; id: string; name: string };

const opened = new WeakMap<BasemapInstance, ActiveMap>();

/** What the open board is drawn with; null when it is not a real-map board. */
export const activeMap = computed<ActiveMap | null>(() => {
  const instance = openBasemapSignal.value;
  return instance ? (opened.get(instance) ?? null) : null;
});

/** The id of the imported map a basemap names, or null for the topographic style. */
export function packOfStyle(basemap: Basemap): string | null {
  const style = (basemap as { style?: unknown }).style;
  return typeof style === 'string' && style.startsWith(PACK_STYLE)
    ? style.slice(PACK_STYLE.length)
    : null;
}

/** The pack that holds the topographic map for a position, if one does. Finished packs first. */
export function packAt(
  position: Readonly<LonLat>,
  list: readonly PackManifest[],
): PackManifest | null {
  const holds = list.filter(
    (m) => m.basemap?.schema === 'openmaptiles' && inBounds(position, m.bounds),
  );
  return holds.find((m) => m.complete) ?? holds[0] ?? null;
}

/**
 * The one-line answer to "where is this map coming from?" for a position. Pure, so it can be
 * tested: the signals are read by {@link statusText}.
 */
export function mapStatus(input: {
  centre: Readonly<LonLat> | null;
  packs: readonly PackManifest[];
  offlineOnly: boolean;
  online: boolean;
  provider: string;
  imported?: string;
}): string {
  if (input.imported) return `Offline map: ${input.imported}`;
  const pack = input.centre ? packAt(input.centre, input.packs) : null;
  if (pack) return `Offline pack: ${pack.name}`;
  if (input.offlineOnly) return 'Offline only · no pack here';
  if (!input.online) return 'No connection · no pack here';
  return `Online map · ${input.provider}`;
}

/** The status line for the open world board. Changes only when the words do. */
export const statusText = computed(() => {
  void packsRevision.value;
  const map = activeMap.value;
  return mapStatus({
    centre: projection.value?.centre ?? null,
    packs: packs.value,
    offlineOnly: setting<boolean>(SETTINGS.offlineOnly).value === true,
    online: online.value,
    provider: (void setting<string>(SETTINGS.vector).value, vectorProviderName()),
    ...(map?.kind === 'pack' ? { imported: map.name } : {}),
  });
});

/** True when the view's centre has no map to draw: no pack there, and no network allowed. */
export const nothingHere = computed(() => {
  void packsRevision.value;
  const centre = projection.value?.centre;
  if (!centre || activeMap.value?.kind !== 'topo') return false;
  if (!(setting<boolean>(SETTINGS.offlineOnly).value === true || !online.value)) return false;
  return !packAt(centre, packs.value);
});

/** Heights of the real ground, from elevation tiles through the resolver. */
export function worldElevation(): ElevationService {
  const dem = demProfile(demSetting());
  return demElevation({
    name: dem.name,
    getTile: demTile,
    maxZoom: dem.maxZoom,
    tileSize: dem.tileSize,
  });
}

function placeResult(entry: PlaceEntry): PlaceResult {
  const word = PLACE_WORDS[entry.c];
  return {
    name: entry.n,
    detail: entry.e !== undefined ? `${word} · ${entry.e} m` : word,
    at: entry.p,
    zoom: PLACE_ZOOM[entry.c],
  };
}

/** Finds places by name in every installed pack. Never asks a server. */
export async function searchInstalledPlaces(query: string, limit = 8): Promise<PlaceResult[]> {
  if (query.trim().length < 2) return [];
  const all: PlaceEntry[] = [];
  for (const manifest of packs.value) {
    if (manifest.places) all.push(...(await packPlaces(manifest.id)));
  }
  const seen = new Set<string>();
  const out: PlaceResult[] = [];
  for (const entry of searchPlaces(all, query, limit * 2)) {
    const key = `${entry.n}|${entry.c}|${entry.p[0].toFixed(2)}|${entry.p[1].toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(placeResult(entry));
    if (out.length >= limit) break;
  }
  return out;
}

/** The ground a view shows, for a view of the given size. */
function viewGround(centre: Readonly<LonLat>, zoom: number, width: number, height: number): Bounds {
  const c = lonLatToWorldPixel(centre, zoom);
  const tl = worldPixelToLonLat([c[0] - width / 2, c[1] - height / 2], zoom);
  const br = worldPixelToLonLat([c[0] + width / 2, c[1] + height / 2], zoom);
  return [tl[0], br[1], br[0], tl[1]];
}

/** Widens or heightens a box about its centre until it has the given shape on the map. */
function toAspect(bounds: Readonly<Bounds>, aspect: number): Bounds {
  const a = lonLatToWorldPixel([bounds[0], bounds[3]], 0);
  const b = lonLatToWorldPixel([bounds[2], bounds[1]], 0);
  const cx = (a[0] + b[0]) / 2;
  const cy = (a[1] + b[1]) / 2;
  let w = Math.max(b[0] - a[0], 1e-9);
  let h = Math.max(b[1] - a[1], 1e-9);
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  const tl = worldPixelToLonLat([cx - w / 2, Math.max(0, cy - h / 2)], 0);
  const br = worldPixelToLonLat([cx + w / 2, Math.min(512, cy + h / 2)], 0);
  return [tl[0], br[1], br[0], tl[1]];
}

interface Chosen {
  /** Makes the style afresh (MapLibre keeps what it is given). */
  style(): StyleSpecification;
  name: string;
  attribution: string;
  maxZoom: number;
  home: Bounds | null;
  imported: OpenPack | null;
}

async function choose(basemap: Basemap): Promise<Chosen> {
  const protocol = await import('./tiles/protocol.js');
  protocol.installProtocol();
  const id = packOfStyle(basemap);
  const pack = id ? openPack(id) : undefined;
  const layer = pack?.manifest.basemap;
  if (pack && layer && layer.schema !== 'openmaptiles') {
    const imported = await import('./style/imported.js');
    const tiles = protocol.TILE_URLS.pack(pack.manifest.id);
    let style: () => StyleSpecification;
    if (layer.schema === 'protomaps') {
      style = () => imported.protomapsStyle(tiles, layer);
    } else if (layer.schema === 'raster') {
      const metadata = ((await pack.basemap?.getMetadata()) ?? {}) as Record<string, unknown>;
      const size = typeof metadata['tileSize'] === 'number' ? metadata['tileSize'] : 256;
      style = () => imported.rasterStyle(tiles, layer, size);
    } else {
      const metadata = ((await pack.basemap?.getMetadata()) ?? {}) as Record<string, unknown>;
      const ids = vectorLayerIds(metadata);
      style = () => imported.plainStyle(tiles, layer, ids);
    }
    return {
      style,
      name: pack.manifest.name,
      attribution: layer.attribution,
      maxZoom: Math.min(WORLD_MAX_ZOOM, layer.maxZoom + (layer.schema === 'raster' ? 2 : 5)),
      home: pack.manifest.bounds,
      imported: pack,
    };
  }
  const { topoStyle } = await import('./style/topo.js');
  const dem = demProfile(demSetting());
  return {
    style: () => {
      const style = topoStyle({
        vectorTiles: protocol.TILE_URLS.basemap,
        vectorMaxZoom: 14,
        demTiles: protocol.TILE_URLS.dem,
        demMaxZoom: dem.maxZoom,
        demTileSize: dem.tileSize,
        contourTiles: protocol.contourTiles(),
        sprite: protocol.TILE_URLS.sprite,
      });
      return applyStyle(style, basemap.kind === 'world' ? basemap.style : undefined);
    },
    name: 'Real map',
    attribution: topoCredit(),
    maxZoom: WORLD_MAX_ZOOM,
    home: null,
    imported: null,
  };
}

let watching = false;

/** Redraws the open map when packs, the offline switch or the tile addresses change. */
function watchSources(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  let first = true;
  effect(() => {
    void redrawRevision.value;
    void setting<boolean>(SETTINGS.offlineOnly).value;
    void setting<string>(SETTINGS.vector).value;
    void setting<string>(SETTINGS.dem).value;
    void online.value;
    if (first) {
      first = false;
      return;
    }
    void reloadSources();
  });
}

/** Drops cached tiles and asks the open map for them again. */
export async function reloadSources(): Promise<void> {
  resetEndpoints();
  clearDemCache();
  const { resetContours } = await import('./tiles/protocol.js');
  resetContours();
  const map = liveMap();
  if (!map?.style) return;
  for (const [id, spec] of Object.entries(map.getStyle().sources)) {
    const tiles = (spec as { tiles?: string[] }).tiles;
    if (!tiles?.[0]?.startsWith('talc')) continue;
    const source = map.getSource(id) as { setTiles?: (tiles: string[]) => unknown } | undefined;
    source?.setTiles?.(tiles);
  }
}

async function open(basemap: Basemap, board: Board): Promise<BasemapInstance> {
  await loadPacks();
  const chosen = await choose(basemap);
  watchSources();
  const current = (): Board => {
    const live = committedBoard.peek();
    return live.id === board.id ? live : board;
  };
  const home = (): Bounds => {
    const content = contentBounds(current());
    if (content) return frameBounds(content);
    if (chosen.home) return chosen.home;
    // An empty board opens on the newest offline map when there is one: that is where the
    // user means to work.
    const newest = packs.peek().find((m) => m.kind === 'region');
    return newest ? newest.bounds : HOME;
  };
  const instance: BasemapInstance = {
    name: chosen.name,
    style: chosen.style(),
    get bounds() {
      return home();
    },
    extent: WORLD,
    maxZoom: chosen.maxZoom,
    attribution: chosen.attribution,
    formatter: 'latlon',
    status: () => statusText.value,
    elevation: worldElevation(),
    async search(query) {
      const local = await searchInstalledPlaces(query);
      const towns = await cities(query).catch(() => []);
      return [
        ...local,
        ...towns.filter(
          (t) =>
            !local.some(
              (l) =>
                l.name === t.name &&
                Math.abs(l.at[0] - t.at[0]) < 0.05 &&
                Math.abs(l.at[1] - t.at[1]) < 0.05,
            ),
        ),
      ].slice(0, 8);
    },
    async snapshot(request: SnapshotRequest = {}) {
      const { renderSnapshot } = await import('./snapshot.js');
      const width = request.width ?? 1280;
      const now = current();
      let bounds = request.bounds;
      if (!bounds) {
        const content = contentBounds(now);
        bounds = content
          ? frameBounds(content)
          : now.view
            ? viewGround(now.view.centre, now.view.zoom, 1280, 896)
            : home();
        const size = mercatorSize(bounds);
        const aspect = request.height ? width / request.height : size.width / size.height;
        bounds = toAspect(bounds, Math.min(2.2, Math.max(0.6, aspect)));
      }
      return renderSnapshot({
        style: chosen.style(),
        bounds,
        width,
        scale: request.scale ?? 2,
        attribution: chosen.attribution,
        // A small picture (a library preview) is not worth a long wait for slow tiles.
        timeoutMs: width <= 400 ? 6000 : 20_000,
      });
    },
  };
  opened.set(
    instance,
    chosen.imported
      ? { kind: 'pack', id: chosen.imported.manifest.id, name: chosen.imported.manifest.name }
      : { kind: 'topo' },
  );
  return instance;
}

/** Whether tiles could be fetched right now. */
export function canFetch(): boolean {
  return !offlineOnly() && online.peek();
}

/** The packs a board could be drawn with by itself: imported maps in other schemas. */
export function importedMaps(): PackManifest[] {
  return packs.value.filter((m) => m.basemap && m.basemap.schema !== 'openmaptiles');
}

registerBasemapProvider({ kind: 'world', name: 'Real map', open });
