// Moving packs in and out of the app: exporting a pack as one file, importing one, and bringing
// in a plain PMTiles file made elsewhere.
//
// An exported pack is a `.talcmap` file: a zip archive, stored without compression, holding the
// pack folder's files (manifest.json, basemap.pmtiles, dem.pmtiles, places.json).

import type { Bounds } from '@talcmap/core';
import type { FileType, OpenedFile } from '../../../platform/index.js';
import { platform } from '../../../platform/index.js';
import { readArchiveIndex } from '../pmtiles/format.js';
import { openArchive, archiveTile } from '../pmtiles/reader.js';
import { newPackId, openPack, packsChanged, saveManifest } from './library.js';
import type { PlaceEntry, PlaceIndex } from './places.js';
import { extractPlaces, mergePlaces } from './places.js';
import { detectSchema, isTerrarium, tileFormat } from './schema.js';
import { packStore, requestPersistence } from './store.js';
import type { PackManifest } from './types.js';
import { MANIFEST_VERSION, PACK_FILES, readManifest } from './types.js';
import { unzip, zipStored } from './zip.js';
import { tileFromId } from '@talcmap/core';

/** An exported pack. */
export const PACK_FILE: FileType = {
  description: 'Talcmap offline map',
  mime: 'application/zip',
  extensions: ['.talcmap'],
};

/** A PMTiles archive. */
export const PMTILES_FILE: FileType = {
  description: 'PMTiles map',
  mime: 'application/octet-stream',
  extensions: ['.pmtiles'],
};

/** Everything the import dialog accepts. */
export const MAP_FILES: FileType = {
  description: 'Offline map',
  mime: 'application/octet-stream',
  extensions: ['.talcmap', '.pmtiles', '.zip'],
};

/** A safe file name for a pack. */
export function packFileName(name: string): string {
  const clean = [...name]
    .map((c) => (c.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(c) ? ' ' : c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return `${clean || 'Offline map'}${PACK_FILE.extensions[0]!}`;
}

/** A pack as one Blob: a stored zip of its files. */
export async function packToBlob(id: string): Promise<{ name: string; blob: Blob }> {
  const store = packStore();
  const manifest = readManifest(
    JSON.parse((await (await store.read(id, PACK_FILES.manifest))?.text()) ?? 'null'),
  );
  if (!manifest) throw new Error('That offline map is no longer there.');
  const files = [];
  for (const name of [
    PACK_FILES.manifest,
    manifest.basemap?.file,
    manifest.dem?.file,
    manifest.places?.file,
  ]) {
    if (!name) continue;
    const data = await store.read(id, name);
    if (data) files.push({ name, data });
  }
  return { name: packFileName(manifest.name), blob: await zipStored(files) };
}

/** Saves a pack where the user chooses. Resolves to the saved name, or null when cancelled. */
export async function exportPack(id: string): Promise<string | null> {
  const { name, blob } = await packToBlob(id);
  return platform().saveFile({ name, type: PACK_FILE, data: blob });
}

async function installZip(blob: Blob): Promise<PackManifest> {
  const entries = await unzip(blob);
  const find = (name: string): (typeof entries)[number] | undefined =>
    entries.find((e) => e.name === name || e.name.endsWith(`/${name}`));
  const manifestEntry = find(PACK_FILES.manifest);
  if (!manifestEntry) throw new Error('This file is not a Talcmap offline map.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(await (await manifestEntry.blob()).text());
  } catch {
    parsed = null;
  }
  const source = readManifest(parsed);
  if (!source) throw new Error('This offline map was made by a newer Talcmap, or is damaged.');
  // A fresh id, so importing a pack twice, or one whose id is taken, never overwrites anything.
  const manifest: PackManifest = { ...source, id: newPackId(source.name) };
  const store = packStore();
  for (const layer of [manifest.basemap, manifest.dem, manifest.places]) {
    if (!layer) continue;
    const entry = find(layer.file);
    if (!entry) throw new Error(`The offline map is missing ${layer.file}.`);
    await store.write(manifest.id, layer.file, await entry.blob());
  }
  await saveManifest(manifest);
  return manifest;
}

function numberArray(value: unknown, length: number): number[] | null {
  return Array.isArray(value) &&
    value.length === length &&
    value.every((n) => typeof n === 'number')
    ? value
    : null;
}

/** Tiles read for names when a PMTiles file is imported: enough for a region, not a planet. */
const PLACE_SCAN_TILES = 6000;

async function scanPlaces(blob: Blob, maxZoom: number): Promise<PlaceEntry[]> {
  const { entries } = await readArchiveIndex(blob);
  const ids: number[] = [];
  for (const e of entries) {
    if (tileFromId(e.tileId).z !== maxZoom) continue;
    for (let i = 0; i < e.runLength && ids.length <= PLACE_SCAN_TILES; i++) ids.push(e.tileId + i);
    if (ids.length > PLACE_SCAN_TILES) return [];
  }
  const archive = openArchive(blob, 'import');
  const lists: PlaceEntry[][] = [];
  for (const id of ids) {
    const t = tileFromId(id);
    const bytes = await archiveTile(archive, t.z, t.x, t.y);
    if (bytes) lists.push(extractPlaces(bytes, t.z, t.x, t.y));
  }
  return mergePlaces(...lists);
}

async function installPmtiles(blob: Blob, fileName: string): Promise<PackManifest> {
  const { header, metadata } = await readArchiveIndex(blob);
  const format = tileFormat(header);
  if (!format) throw new Error('This PMTiles file holds a kind of tile Talcmap cannot draw.');
  const name =
    (typeof metadata['name'] === 'string' && metadata['name'].trim()) ||
    fileName.replace(/\.pmtiles$/i, '') ||
    'Imported map';
  const b = numberArray(header.bounds, 4);
  const bounds: Bounds =
    b && b[0]! < b[2]! && b[1]! < b[3]!
      ? [
          Math.max(-180, b[0]!),
          Math.max(-85.0511, b[1]!),
          Math.min(180, b[2]!),
          Math.min(85.0511, b[3]!),
        ]
      : [-180, -85.0511, 180, 85.0511];
  const attribution =
    typeof metadata['attribution'] === 'string'
      ? metadata['attribution']
          .replace(/<[^>]*>/g, ' ')
          .replace(/&copy;/gi, '©')
          .replace(/\s+/g, ' ')
          .trim()
      : '';
  const manifest: PackManifest = {
    v: MANIFEST_VERSION,
    id: newPackId(name),
    name: name.slice(0, 60),
    kind: 'file',
    bounds,
    created: new Date().toISOString(),
    complete: true,
  };
  const layer = {
    format,
    minZoom: header.minZoom,
    maxZoom: header.maxZoom,
    tiles: header.addressedTiles,
    bytes: blob.size,
    source: fileName,
    attribution,
  };
  const store = packStore();
  if (format !== 'mvt' && isTerrarium(metadata)) {
    // Heights, not a picture: it joins the pool the contours and elevation service draw on.
    const tileSize = typeof metadata['tileSize'] === 'number' ? metadata['tileSize'] : 512;
    manifest.dem = { ...layer, file: PACK_FILES.dem, format, encoding: 'terrarium', tileSize };
    await store.write(manifest.id, PACK_FILES.dem, blob);
  } else {
    const schema = detectSchema(header, metadata);
    manifest.basemap = { ...layer, file: PACK_FILES.basemap, schema };
    await store.write(manifest.id, PACK_FILES.basemap, blob);
    if (schema === 'openmaptiles') {
      const places = await scanPlaces(blob, header.maxZoom).catch(() => []);
      if (places.length) {
        const index: PlaceIndex = { v: 1, places };
        const data = new Blob([JSON.stringify(index)], { type: 'application/json' });
        await store.write(manifest.id, PACK_FILES.places, data);
        manifest.places = { file: PACK_FILES.places, count: places.length, bytes: data.size };
      }
    }
  }
  await saveManifest(manifest);
  return manifest;
}

/** Installs a `.talcmap` pack or a `.pmtiles` file from a Blob. Resolves with its manifest. */
export async function importMapBlob(blob: Blob, fileName: string): Promise<PackManifest> {
  const magic = new Uint8Array(await blob.slice(0, 7).arrayBuffer());
  const isPmtiles = String.fromCharCode(...magic) === 'PMTiles';
  void requestPersistence();
  const manifest = isPmtiles ? await installPmtiles(blob, fileName) : await installZip(blob);
  await packsChanged();
  return openPack(manifest.id)?.manifest ?? manifest;
}

/** Installs a file the user picked. */
export async function importMapFile(file: OpenedFile): Promise<PackManifest> {
  const blob = file.blob
    ? await file.blob()
    : new Blob([(await file.bytes()) as Uint8Array<ArrayBuffer>]);
  return importMapBlob(blob, file.name);
}

/** Asks the user for a map file and installs it. Resolves to null when they cancel. */
export async function pickAndImport(): Promise<PackManifest | null> {
  const file = await platform().openFile([MAP_FILES]);
  return file ? importMapFile(file) : null;
}
