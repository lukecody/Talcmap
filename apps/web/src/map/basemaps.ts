// Basemap providers. A board names its map with `basemap.kind`; the provider registered for that
// kind yields everything the app needs to show it: a MapLibre style, the ground it covers, its
// native grid and coordinate notation, place search, and a static picture for exports.
// `training-area` is registered by features/training-area; `world` and `image` come later.

import type { Basemap, Board, Bounds, ElevationService, LonLat } from '@talcmap/core';
import { isUnit } from '@talcmap/core';
import type { StyleSpecification } from 'maplibre-gl';
import type { BaseGrid, BaseLabel, StaticBase } from '../overlay/index.js';

/** A place found by a basemap's search. */
export interface PlaceResult {
  /** Place name. */
  name: string;
  /** A second line, for example `Place · 453 337`. */
  detail?: string;
  /** Where it is. */
  at: LonLat;
  /** Zoom to fly to. The current zoom when absent. */
  zoom?: number;
}

/** What a caller wants from {@link BasemapInstance.snapshot}. Every field is optional. */
export interface SnapshotRequest {
  /** The ground the picture must cover. The whole map, or the board's extent, when absent. */
  bounds?: Bounds;
  /** Width the picture will be drawn at, in CSS pixels. Only raster snapshots use it. */
  width?: number;
  /**
   * Height it will be drawn at, in CSS pixels. With no `bounds`, a raster map picks ground of
   * this shape, so the picture fills its frame.
   */
  height?: number;
  /** Device pixels per CSS pixel wanted (2 for a sharp export). Only raster snapshots use it. */
  scale?: number;
}

/** A basemap opened for one board. */
export interface BasemapInstance {
  /** Name shown to users, for example `Training Area 4`. */
  name: string;
  /** The MapLibre style: sources and layers. No `glyphs`: text is drawn with the bundled font. */
  style: StyleSpecification;
  /** The ground to show when the view is fitted, as `[west, south, east, north]`. */
  bounds: Bounds;
  /** Closest zoom worth offering. */
  maxZoom: number;
  /**
   * Where the camera may go, when that is more than `bounds`: the real world has no edge, so its
   * `bounds` is only what "fit" shows. The camera stays near `bounds` when absent.
   */
  extent?: Bounds;
  /** Credit the map data requires, shown on the board and on exports. Empty for invented ground. */
  attribution: string;
  /** Id of the coordinate formatter for this map (see map/formatters.ts). */
  formatter: string;
  /** The map's own grid, for the numbers along the edge of the board. */
  grid?: BaseGrid;
  /** Place names drawn by the overlay so that they can yield to the plan. */
  labels?: readonly BaseLabel[];
  /** Finds named places. */
  search?(query: string): PlaceResult[] | Promise<PlaceResult[]>;
  /**
   * One line on where the map is coming from, for the side panel: `Online map · OpenFreeMap`,
   * `Offline pack: North region`. May read signals. `<name> · works offline` when absent.
   */
  status?(): string;
  /** Heights of the ground on this map: at a point, along a line, over a box. */
  elevation?: ElevationService;
  /**
   * A static picture of the map for exports, previews and the Talc Pack: vector where the map is
   * vector, a raster snapshot otherwise. A raster map draws the ground and size it is asked for.
   */
  snapshot(request?: SnapshotRequest): StaticBase | Promise<StaticBase>;
  /** Releases anything held (object URLs, caches). */
  dispose?(): void;
}

/** Makes basemaps of one kind. */
export interface BasemapProvider {
  /** The `basemap.kind` it serves. */
  kind: string;
  /** Name shown to users when choosing a map. */
  name: string;
  /** Opens the basemap a board asks for. */
  open(basemap: Basemap, board: Board): BasemapInstance | Promise<BasemapInstance>;
}

const providers = new Map<string, BasemapProvider>();

/** Adds a provider, or replaces the one for the same kind. */
export function registerBasemapProvider(provider: BasemapProvider): void {
  providers.set(provider.kind, provider);
}

/** The provider for a kind, or undefined. */
export function basemapProvider(kind: string): BasemapProvider | undefined {
  return providers.get(kind);
}

/** Every registered provider. */
export function basemapProviders(): BasemapProvider[] {
  return [...providers.values()];
}

const BLANK_BACKGROUND = '#f7f8f7';

/** The box around everything on a board, with a margin; a patch of the world when it is empty. */
function boardBounds(board: Board): Bounds {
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
  if (!Number.isFinite(west)) return [-0.05, -0.05, 0.05, 0.05];
  const pad = Math.max(0.005, (east - west) * 0.15, (north - south) * 0.15);
  return [west - pad, Math.max(-85, south - pad), east + pad, Math.min(85, north + pad)];
}

/**
 * A plain sheet, used when no provider is registered for a board's basemap kind (a map this
 * build cannot show yet). The plan still opens, edits and saves; the basemap entry is untouched.
 */
export function blankBasemap(board: Board): BasemapInstance {
  const bounds = boardBounds(board);
  return {
    name: 'No map',
    style: {
      version: 8,
      sources: {},
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': BLANK_BACKGROUND } },
      ],
    },
    bounds,
    maxZoom: 19,
    attribution: '',
    formatter: 'latlon',
    snapshot: () => ({
      kind: 'svg',
      svg: `<rect width="1" height="1" fill="${BLANK_BACKGROUND}"/>`,
      viewBox: [0, 0, 1, 1],
      bounds,
      background: BLANK_BACKGROUND,
    }),
  };
}

/** Opens the basemap for a board: its provider's, or the blank sheet. */
export async function openBasemap(board: Board): Promise<BasemapInstance> {
  const provider = providers.get(board.basemap.kind);
  if (!provider) return blankBasemap(board);
  try {
    return await provider.open(board.basemap, board);
  } catch (error) {
    console.error(`Could not open the ${board.basemap.kind} basemap`, error);
    return blankBasemap(board);
  }
}
