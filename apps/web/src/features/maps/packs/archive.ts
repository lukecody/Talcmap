// Adding tiles to a pack's archive. A PMTiles file cannot be appended to (its directory sits at
// the front and tile data is kept in tile-id order), so the archive is rebuilt: the directory of
// the old file is read, its tile data is reused as slices of the old Blob without being loaded,
// and the new tiles are woven in.

import type { PmtilesOptions, TileInput } from '../pmtiles/format.js';
import { buildPmtiles, readArchiveIndex } from '../pmtiles/format.js';
import type { BuiltPmtiles } from '../pmtiles/format.js';

/** The tile ids an archive can answer for. */
export async function archiveTileIds(blob: Blob | null): Promise<Set<number>> {
  const ids = new Set<number>();
  if (!blob) return ids;
  const { entries } = await readArchiveIndex(blob);
  for (const e of entries) for (let i = 0; i < e.runLength; i++) ids.add(e.tileId + i);
  return ids;
}

/**
 * Builds an archive holding everything in `old` plus `added` (which win where both have a tile).
 * Tiles in `added` must already be compressed the way `options.tileCompression` says.
 */
export async function mergeArchive(
  old: Blob | null,
  added: readonly TileInput[],
  options: PmtilesOptions,
): Promise<BuiltPmtiles> {
  const tiles: TileInput[] = [];
  if (old) {
    const { header, entries } = await readArchiveIndex(old);
    for (const e of entries) {
      const start = header.dataOffset + e.offset;
      // One slice per distinct tile: every id in a run, and every row at this offset, shares it.
      const part = old.slice(start, start + e.length);
      const key = `@${e.offset}:${e.length}`;
      for (let i = 0; i < e.runLength; i++) {
        tiles.push({ id: e.tileId + i, length: e.length, key, part });
      }
    }
  }
  tiles.push(...added);
  return buildPmtiles(tiles, options);
}
