// What a region pack is on disk: a folder with a manifest and up to three data files.
//
//   <pack id>/manifest.json     this file's PackManifest
//   <pack id>/basemap.pmtiles   the base map tiles (vector, or raster for an imported picture map)
//   <pack id>/dem.pmtiles       elevation tiles (terrarium), when the pack has them
//   <pack id>/places.json       the place index for offline search, when the pack has one

import type { Bounds } from '@talcmap/core';

/** Version of the manifest this build writes. */
export const MANIFEST_VERSION = 1;

/** File names inside a pack folder. */
export const PACK_FILES = {
  manifest: 'manifest.json',
  basemap: 'basemap.pmtiles',
  dem: 'dem.pmtiles',
  places: 'places.json',
} as const;

/** Which pyramid a tile belongs to. */
export type TileLayer = 'basemap' | 'dem';

/** The tile schemas the app knows how to style. */
export type TileSchema = 'openmaptiles' | 'protomaps' | 'raster' | 'unknown';

/** One tile archive inside a pack. */
export interface PackLayer {
  /** File name inside the pack folder. */
  file: string;
  /** Tile format: `mvt`, `png`, `jpg` or `webp`. */
  format: 'mvt' | 'png' | 'jpg' | 'webp';
  /** Shallowest zoom held. */
  minZoom: number;
  /** Deepest zoom held. */
  maxZoom: number;
  /** Tiles that can be asked for. */
  tiles: number;
  /** Size of the file in bytes. */
  bytes: number;
  /** Where the tiles came from: a URL template or a file name. */
  source: string;
  /** The tile set's version, when the source has one (`20261214_190122_pt`). */
  version?: string;
  /** Credit line the data requires. */
  attribution: string;
}

/** The base map layer of a pack. */
export interface BasemapLayer extends PackLayer {
  /** Which schema the tiles follow, so the right style is used. */
  schema: TileSchema;
}

/** The elevation layer of a pack. */
export interface DemLayer extends PackLayer {
  /** How heights are encoded. */
  encoding: 'terrarium';
  /** Pixels along one side of a tile. */
  tileSize: number;
}

/** What a download still has to fetch, kept so it can be resumed. */
export interface PackPlan {
  /** Deepest base map zoom wanted. */
  basemapMaxZoom: number;
  /** Deepest elevation zoom wanted; -1 for no elevation. */
  demMaxZoom: number;
  /**
   * While the download is unfinished: ids of tiles the servers had nothing for, so they are not
   * asked for again. Dropped when the pack is complete.
   */
  empty?: { basemap: number[]; dem: number[] };
}

/** A pack's manifest. */
export interface PackManifest {
  /** Manifest version. */
  v: number;
  /** Folder name; unique on the device. */
  id: string;
  /** Name shown to users. */
  name: string;
  /** `region` for an area downloaded in the app, `file` for a PMTiles file brought in whole. */
  kind: 'region' | 'file';
  /** The ground covered, as `[west, south, east, north]`. */
  bounds: Bounds;
  /** When it was made, ISO 8601. */
  created: string;
  /** False while a download has parts left. */
  complete: boolean;
  /** The base map tiles. */
  basemap?: BasemapLayer;
  /** The elevation tiles. */
  dem?: DemLayer;
  /** The place index. */
  places?: { file: string; count: number; bytes: number };
  /** For a region pack: what was asked for. */
  plan?: PackPlan;
}

/** Total bytes a pack takes on the device. */
export function packBytes(manifest: PackManifest): number {
  return (
    (manifest.basemap?.bytes ?? 0) + (manifest.dem?.bytes ?? 0) + (manifest.places?.bytes ?? 0)
  );
}

/** Checks that parsed JSON is a manifest this build can use. Returns it, or null. */
export function readManifest(value: unknown): PackManifest | null {
  if (!value || typeof value !== 'object') return null;
  const m = value as Partial<PackManifest>;
  if (typeof m.v !== 'number' || m.v > MANIFEST_VERSION) return null;
  if (typeof m.id !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(m.id)) return null;
  if (typeof m.name !== 'string') return null;
  const b = m.bounds;
  if (!Array.isArray(b) || b.length !== 4 || !b.every((n) => typeof n === 'number')) return null;
  if (!(b[0] < b[2] && b[1] < b[3])) return null;
  const layer = (l: unknown): boolean =>
    !!l &&
    typeof l === 'object' &&
    typeof (l as PackLayer).file === 'string' &&
    typeof (l as PackLayer).minZoom === 'number' &&
    typeof (l as PackLayer).maxZoom === 'number';
  if (m.basemap !== undefined && !layer(m.basemap)) return null;
  if (m.dem !== undefined && !layer(m.dem)) return null;
  return {
    ...(m as PackManifest),
    kind: m.kind === 'file' ? 'file' : 'region',
    created: typeof m.created === 'string' ? m.created : new Date(0).toISOString(),
    complete: m.complete !== false,
  };
}
