// Settings for real-world maps, and the facts about the tile hosts the app knows by default.
// Nothing here makes a request.

import { registerSetting, setting } from '../../state/settings.js';

/** Setting keys. */
export const SETTINGS = {
  /** Address of the vector tiles' TileJSON (or a `{z}/{x}/{y}` tile template). */
  vector: 'maps.vectorTileJson',
  /** Elevation tile template with `{z}`, `{x}` and `{y}`. */
  dem: 'maps.demUrl',
  /** When on, the map is drawn from installed packs only and nothing is fetched. */
  offlineOnly: 'maps.offlineOnly',
} as const;

/** Where tiles come from until the user says otherwise. */
export const DEFAULT_ENDPOINTS = {
  vector: 'https://tiles.openfreemap.org/planet',
  dem: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',
} as const;

/** Credit for OpenFreeMap's tiles, as its terms word it. */
export const OPENFREEMAP_CREDIT = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap';

/** What a tile provider allows one offline download to be (OpenFreeMap's terms, 24 Nov 2026). */
export const DOWNLOAD_LIMITS = {
  /** Most tiles in one download. */
  tiles: 3000,
  /** Most bytes in one download. */
  bytes: 50 * 1024 * 1024,
  /** Most requests in flight at once. */
  parallel: 4,
} as const;

registerSetting({
  key: SETTINGS.offlineOnly,
  label: 'Offline maps only',
  description: 'Draw real maps from installed packs and never fetch tiles.',
  default: false,
  ui: { kind: 'toggle' },
});
registerSetting({
  key: SETTINGS.vector,
  label: 'Map tiles (TileJSON address)',
  description: 'OpenMapTiles schema. Used for real maps while online and for downloads.',
  default: DEFAULT_ENDPOINTS.vector,
  ui: { kind: 'text' },
});
registerSetting({
  key: SETTINGS.dem,
  label: 'Elevation tiles (address with {z}/{x}/{y})',
  description: 'Terrarium encoding. Contours and heights are in metres.',
  default: DEFAULT_ENDPOINTS.dem,
  ui: { kind: 'text' },
});

/** True when the user has switched network map tiles off. */
export function offlineOnly(): boolean {
  return setting<boolean>(SETTINGS.offlineOnly).value === true;
}

/** The configured vector tiles address. */
export function vectorSetting(): string {
  const value = setting<string>(SETTINGS.vector).value;
  return typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_ENDPOINTS.vector;
}

/** The configured elevation tile template. */
export function demSetting(): string {
  const value = setting<string>(SETTINGS.dem).value;
  return typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_ENDPOINTS.dem;
}

/** The host of an address, or an empty string when it is not one. */
export function hostOf(url: string): string {
  try {
    return new URL(url.replace(/\{[^}]+\}/g, '0')).host;
  } catch {
    return '';
  }
}

/** A short name for the vector tile host, for the status line. */
export function vectorProviderName(): string {
  const host = hostOf(vectorSetting());
  if (host.endsWith('openfreemap.org')) return 'OpenFreeMap';
  return host || 'custom tiles';
}

/** The credit line for the topographic style over the configured hosts. */
export function topoCredit(): string {
  const host = hostOf(vectorSetting());
  const vector = host.endsWith('openfreemap.org')
    ? OPENFREEMAP_CREDIT
    : '© OpenMapTiles © OpenStreetMap contributors';
  const dem = demProfile(demSetting()).attribution;
  return dem ? `${vector} · ${dem}` : vector;
}

/** The only hosts the maps feature will ever contact: those of the two configured addresses. */
export function mapHosts(): string[] {
  return [...new Set([hostOf(vectorSetting()), hostOf(demSetting())].filter(Boolean))];
}

/** Facts about an elevation tile host. */
export interface DemProfile {
  /** Name for the status line and elevation service. */
  name: string;
  /** Credit line. */
  attribution: string;
  /** Deepest zoom served. */
  maxZoom: number;
  /** Pixels along one side of a tile. */
  tileSize: number;
  /** Tile format. */
  format: 'webp' | 'png';
}

/** What is known about the elevation host in an address. Unknown hosts get safe guesses. */
export function demProfile(template: string): DemProfile {
  const host = hostOf(template);
  const format = /\.png(\?|$)/i.test(template) ? 'png' : 'webp';
  if (host.endsWith('mapterhorn.com')) {
    return { name: 'Mapterhorn', attribution: '© Mapterhorn', maxZoom: 12, tileSize: 512, format };
  }
  if (template.includes('elevation-tiles-prod')) {
    return {
      name: 'Terrain Tiles',
      attribution: 'Terrain Tiles: Mapzen, AWS Open Data',
      maxZoom: 15,
      tileSize: 256,
      format: 'png',
    };
  }
  return {
    name: host || 'Elevation',
    attribution: host ? `Elevation: ${host}` : '',
    maxZoom: 12,
    tileSize: 512,
    format,
  };
}
