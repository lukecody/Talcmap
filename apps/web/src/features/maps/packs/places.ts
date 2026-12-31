// The place index: named places, peaks and waters pulled out of a pack's vector tiles when it is
// installed, so the search box works with no network and no geocoding service. Small enough to
// keep as one JSON file per pack and search in memory.

import { VectorTile } from '@mapbox/vector-tile';
import type { LonLat } from '@talcmap/core';
import { tilePointToLonLat } from '@talcmap/core';
import { PbfReader } from 'pbf';

/** What kind of thing a place is. */
export type PlaceClass =
  | 'city'
  | 'town'
  | 'village'
  | 'suburb'
  | 'hamlet'
  | 'locality'
  | 'airfield'
  | 'peak'
  | 'water'
  | 'river';

/** One named place. Keys are short because there are thousands. */
export interface PlaceEntry {
  /** Name. */
  n: string;
  /** Another name to match on (the English name where the local one differs). */
  a?: string;
  /** What it is. */
  c: PlaceClass;
  /** Where it is. */
  p: LonLat;
  /** Height in metres, for peaks. */
  e?: number;
}

/** The contents of a pack's `places.json`. */
export interface PlaceIndex {
  /** Format version. */
  v: 1;
  /** The places, most important kinds first. */
  places: PlaceEntry[];
}

const ORDER: PlaceClass[] = [
  'city',
  'town',
  'village',
  'airfield',
  'suburb',
  'peak',
  'hamlet',
  'water',
  'river',
  'locality',
];

/** Words shown for each kind. */
export const PLACE_WORDS: Record<PlaceClass, string> = {
  city: 'City',
  town: 'Town',
  village: 'Village',
  suburb: 'Suburb',
  hamlet: 'Hamlet',
  locality: 'Place',
  airfield: 'Airfield',
  peak: 'Peak',
  water: 'Water',
  river: 'River',
};

/** Zoom to fly to for each kind. */
export const PLACE_ZOOM: Record<PlaceClass, number> = {
  city: 11.5,
  town: 12.5,
  village: 14,
  suburb: 14,
  hamlet: 15,
  locality: 15,
  airfield: 13,
  peak: 14.5,
  water: 13.5,
  river: 13.5,
};

const PLACE_CLASSES: Record<string, PlaceClass> = {
  city: 'city',
  town: 'town',
  village: 'village',
  suburb: 'suburb',
  quarter: 'suburb',
  neighbourhood: 'suburb',
  hamlet: 'hamlet',
  isolated_dwelling: 'locality',
  island: 'locality',
  islet: 'locality',
  locality: 'locality',
};

/** Text ready for matching: lower case, accents removed, punctuation as spaces. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * The named places in one vector tile (OpenMapTiles schema): settlements, peaks, lakes, rivers
 * and airfields. Points in the tile's buffer are left for the neighbouring tile.
 */
export function extractPlaces(bytes: Uint8Array, z: number, x: number, y: number): PlaceEntry[] {
  if (!bytes.length) return [];
  let tile: VectorTile;
  try {
    tile = new VectorTile(new PbfReader(bytes));
  } catch {
    return [];
  }
  const out: PlaceEntry[] = [];
  const add = (
    layerName: string,
    classOf: (props: Record<string, unknown>) => PlaceClass | null,
    lines = false,
  ): void => {
    const layer = tile.layers[layerName];
    if (!layer) return;
    const linesSeen = new Set<string>();
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const props = feature.properties as Record<string, unknown>;
      const cls = classOf(props);
      if (!cls) continue;
      const local = text(props['name']);
      const latin = text(props['name:latin']);
      const english = text(props['name_en']) || text(props['name:en']);
      const name = latin || local || english;
      if (!name) continue;
      let at: { x: number; y: number } | undefined;
      if (feature.type === 1) {
        at = feature.loadGeometry()[0]?.[0];
      } else if (lines && feature.type === 2) {
        if (linesSeen.has(name)) continue;
        const line = feature.loadGeometry()[0];
        at = line?.[Math.floor(line.length / 2)];
        linesSeen.add(name);
      }
      if (!at) continue;
      const extent = feature.extent;
      if (at.x < 0 || at.y < 0 || at.x >= extent || at.y >= extent) continue;
      const lonLat = tilePointToLonLat([x + at.x / extent, y + at.y / extent], z);
      const entry: PlaceEntry = {
        n: name,
        c: cls,
        p: [Math.round(lonLat[0] * 1e5) / 1e5, Math.round(lonLat[1] * 1e5) / 1e5],
      };
      const other = [english, local].find((v) => v && fold(v) !== fold(name));
      if (other) entry.a = other;
      const ele = Number(props['ele']);
      if (cls === 'peak' && Number.isFinite(ele)) entry.e = Math.round(ele);
      out.push(entry);
    }
  };
  add('place', (p) => PLACE_CLASSES[text(p['class'])] ?? null);
  add('mountain_peak', () => 'peak');
  add('water_name', () => 'water');
  add('aerodrome_label', () => 'airfield');
  add('waterway', (p) => (text(p['class']) === 'river' ? 'river' : null), true);
  return out;
}

function identity(entry: PlaceEntry): string {
  // Rivers and lakes are named in tile after tile: keep one every ten kilometres or so.
  const places = entry.c === 'river' || entry.c === 'water' ? 1 : 3;
  return `${entry.c}|${fold(entry.n)}|${entry.p[0].toFixed(places)}|${entry.p[1].toFixed(places)}`;
}

/** Joins lists of places, dropping repeats, most important kinds first then by name. */
export function mergePlaces(...lists: readonly PlaceEntry[][]): PlaceEntry[] {
  const seen = new Map<string, PlaceEntry>();
  for (const list of lists) {
    for (const entry of list) {
      const key = identity(entry);
      if (!seen.has(key)) seen.set(key, entry);
    }
  }
  return [...seen.values()].sort(
    (a, b) => ORDER.indexOf(a.c) - ORDER.indexOf(b.c) || a.n.localeCompare(b.n),
  );
}

function matchRank(name: string, query: string): number {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(` ${query}`)) return 2;
  return name.includes(query) ? 3 : -1;
}

/**
 * Finds places by name. Exact names come first, then names that start with the query, then
 * names with a word that does, then any that contain it; within each, towns before hamlets.
 */
export function searchPlaces(
  places: readonly PlaceEntry[],
  query: string,
  limit = 8,
): PlaceEntry[] {
  const q = fold(query);
  if (!q) return [];
  const found: { entry: PlaceEntry; score: number }[] = [];
  for (const entry of places) {
    let rank = matchRank(fold(entry.n), q);
    if (rank < 0 && entry.a) rank = matchRank(fold(entry.a), q);
    if (rank < 0) continue;
    found.push({
      entry,
      score: rank * 100 + ORDER.indexOf(entry.c) * 2 + (entry.n.length > 24 ? 1 : 0),
    });
  }
  found.sort((a, b) => a.score - b.score || a.entry.n.localeCompare(b.entry.n));
  return found.slice(0, limit).map((f) => f.entry);
}
