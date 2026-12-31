// Working out what an imported PMTiles file holds, from its header and metadata, so the right
// style is drawn: OpenMapTiles, Protomaps (version 4 of its basemap schema), or a raster picture.

import type { PmtilesHeader } from '../pmtiles/format.js';
import { TILE_TYPE } from '../pmtiles/format.js';
import type { PackLayer, TileSchema } from './types.js';

/** Layer names only OpenMapTiles has. */
const OPENMAPTILES = [
  'transportation',
  'transportation_name',
  'water_name',
  'mountain_peak',
  'aeroway',
  'housenumber',
  'landcover',
  'park',
  'waterway',
];
/** Layer names only the Protomaps basemap has. */
const PROTOMAPS = [
  'roads',
  'earth',
  'places',
  'pois',
  'landuse_zoom',
  'transit',
  'physical_point',
  'physical_line',
  'natural',
  'buildings',
];

const words = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The layer ids listed in a tile set's metadata (PMTiles metadata or TileJSON). */
export function vectorLayerIds(metadata: Record<string, unknown>): string[] {
  let layers: unknown = metadata['vector_layers'];
  // Some writers nest the TileJSON as a string under `json`.
  if (!Array.isArray(layers) && typeof metadata['json'] === 'string') {
    try {
      layers = (JSON.parse(metadata['json']) as Record<string, unknown>)['vector_layers'];
    } catch {
      layers = undefined;
    }
  }
  if (!Array.isArray(layers)) return [];
  return layers
    .map((l) => (l && typeof l === 'object' ? (l as { id?: unknown }).id : undefined))
    .filter((id): id is string => typeof id === 'string');
}

/** The tile format a header declares, or null when it is not one the app can draw. */
export function tileFormat(header: Pick<PmtilesHeader, 'tileType'>): PackLayer['format'] | null {
  switch (header.tileType) {
    case TILE_TYPE.mvt:
      return 'mvt';
    case TILE_TYPE.png:
      return 'png';
    case TILE_TYPE.jpeg:
      return 'jpg';
    case TILE_TYPE.webp:
      return 'webp';
    default:
      return null;
  }
}

/** Which schema a tile set follows. */
export function detectSchema(
  header: Pick<PmtilesHeader, 'tileType'>,
  metadata: Record<string, unknown>,
): TileSchema {
  const format = tileFormat(header);
  if (!format) return 'unknown';
  if (format !== 'mvt') return 'raster';
  const ids = new Set(vectorLayerIds(metadata));
  const score = (names: string[]): number => names.filter((n) => ids.has(n)).length;
  const omt = score(OPENMAPTILES);
  const pm = score(PROTOMAPS);
  if (omt >= 2 && omt > pm) return 'openmaptiles';
  if (pm >= 2 && pm > omt) return 'protomaps';
  // No layer list to go on: fall back to what the file says about itself.
  const text = ['name', 'description', 'attribution']
    .map((key) => words(metadata[key]))
    .join(' ')
    .toLowerCase();
  if (text.includes('protomaps')) return 'protomaps';
  if (text.includes('openmaptiles') || text.includes('openfreemap')) return 'openmaptiles';
  return 'unknown';
}

/** True when an elevation archive's metadata says its tiles are terrarium-encoded heights. */
export function isTerrarium(metadata: Record<string, unknown>): boolean {
  return words(metadata['encoding']).toLowerCase() === 'terrarium';
}
