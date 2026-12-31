// The packs installed on this device: their manifests as a signal for the UI, and their archives
// opened for reading. Everything that changes a pack goes through here, so the map and the
// search box hear about it.

import { signal } from '@preact/signals';
import type { PMTiles } from 'pmtiles';
import { openArchive } from '../pmtiles/reader.js';
import type { PlaceEntry, PlaceIndex } from './places.js';
import { packStore } from './store.js';
import type { PackManifest } from './types.js';
import { PACK_FILES, readManifest } from './types.js';

/** A pack ready to serve tiles. */
export interface OpenPack {
  /** Its manifest. */
  manifest: PackManifest;
  /** The base map archive, when the pack has one. */
  basemap: PMTiles | null;
  /** The elevation archive, when the pack has one. */
  dem: PMTiles | null;
}

/** Every installed pack, newest first. */
export const packs = signal<PackManifest[]>([]);

/** Goes up by one whenever any pack's tiles change, so open maps know to redraw. */
export const packsRevision = signal(0);

let open = new Map<string, OpenPack>();
let loading: Promise<PackManifest[]> | null = null;
let places = new Map<string, Promise<PlaceEntry[]>>();

async function readJson(folder: string, name: string): Promise<unknown> {
  const blob = await packStore().read(folder, name);
  if (!blob) return null;
  try {
    return JSON.parse(await blob.text()) as unknown;
  } catch {
    return null;
  }
}

async function scan(): Promise<PackManifest[]> {
  const store = packStore();
  const next = new Map<string, OpenPack>();
  for (const folder of await store.folders()) {
    const manifest = readManifest(await readJson(folder, PACK_FILES.manifest));
    if (!manifest || manifest.id !== folder) continue;
    const basemap = manifest.basemap ? await store.read(folder, manifest.basemap.file) : null;
    const dem = manifest.dem ? await store.read(folder, manifest.dem.file) : null;
    next.set(folder, {
      manifest,
      basemap: basemap ? openArchive(basemap, `${folder}/basemap`) : null,
      dem: dem ? openArchive(dem, `${folder}/dem`) : null,
    });
  }
  open = next;
  places = new Map();
  const list = [...next.values()]
    .map((p) => p.manifest)
    .sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : 0));
  packs.value = list;
  return list;
}

/** Reads the installed packs from storage. Later calls reuse the first unless `force` is set. */
export function loadPacks(force = false): Promise<PackManifest[]> {
  if (force || !loading) {
    loading = scan().catch((error: unknown) => {
      console.warn('Could not read the offline maps', error);
      return [];
    });
  }
  return loading;
}

/** Goes up when open maps should ask for their tiles again. */
export const redrawRevision = signal(0);

/**
 * Re-reads everything after a pack's files changed. Open maps ask for their tiles again unless
 * `redraw` is false: a download that finishes while the map is being drawn from the network
 * changes nothing on screen, and asking the server again for the same view would be rude.
 */
export async function packsChanged(redraw = true): Promise<void> {
  await loadPacks(true);
  packsRevision.value++;
  if (redraw) redrawRevision.value++;
}

/** The opened packs, in the order tiles should be looked for: finished packs first, newest first. */
export function openPacks(): OpenPack[] {
  return [...open.values()].sort(
    (a, b) =>
      Number(b.manifest.complete) - Number(a.manifest.complete) ||
      (a.manifest.created < b.manifest.created ? 1 : -1),
  );
}

/** One opened pack, or undefined. */
export function openPack(id: string): OpenPack | undefined {
  return open.get(id);
}

/** Writes a pack's manifest. */
export async function saveManifest(manifest: PackManifest): Promise<void> {
  await packStore().write(
    manifest.id,
    PACK_FILES.manifest,
    new Blob([JSON.stringify(manifest, null, 1)], { type: 'application/json' }),
  );
}

/** Renames a pack. */
export async function renamePack(id: string, name: string): Promise<void> {
  const pack = open.get(id);
  const clean = name.trim().slice(0, 60);
  if (!pack || !clean || clean === pack.manifest.name) return;
  await saveManifest({ ...pack.manifest, name: clean });
  await loadPacks(true);
}

/** Deletes a pack and its files. */
export async function deletePack(id: string): Promise<void> {
  await packStore().remove(id);
  await packsChanged();
}

/** A pack's place index; empty when it has none. Read once and kept. */
export function packPlaces(id: string): Promise<PlaceEntry[]> {
  let pending = places.get(id);
  if (!pending) {
    pending = (async () => {
      const manifest = open.get(id)?.manifest;
      if (!manifest?.places) return [];
      const index = (await readJson(id, manifest.places.file)) as PlaceIndex | null;
      return Array.isArray(index?.places) ? index.places : [];
    })();
    places.set(id, pending);
  }
  return pending;
}

/** A new folder name for a pack: a slug of its name plus a few random characters. */
export function newPackId(name: string): string {
  const slug =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'map';
  let tail = '';
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 6; i++) tail += letters[Math.floor(Math.random() * letters.length)];
  return `${slug}-${tail}`;
}
