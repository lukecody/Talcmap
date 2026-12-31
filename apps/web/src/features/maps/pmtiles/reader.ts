// Reading tiles out of a PMTiles archive held in a Blob (a file in the pack store, or one the
// user picked), with the `pmtiles` package doing the directory walking and caching.

import { PMTiles } from 'pmtiles';
import type { RangeResponse, Source } from 'pmtiles';

/** A `pmtiles` source over a Blob. `key` names it in the reader's cache, so make it unique. */
export class BlobSource implements Source {
  constructor(
    private readonly blob: Blob,
    private readonly key: string,
  ) {}
  getKey(): string {
    return this.key;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    return { data: await this.blob.slice(offset, offset + length).arrayBuffer() };
  }
}

let opened = 0;

/** Opens an archive for reading. Each call gets its own cache key, so a rewritten file is re-read. */
export function openArchive(blob: Blob, name: string): PMTiles {
  return new PMTiles(new BlobSource(blob, `${name}#${++opened}`));
}

/** A tile's bytes, decompressed, or null when the archive does not hold it. */
export async function archiveTile(
  archive: PMTiles,
  z: number,
  x: number,
  y: number,
  signal?: AbortSignal,
): Promise<Uint8Array | null> {
  const found = await archive.getZxy(z, x, y, signal);
  return found ? new Uint8Array(found.data) : null;
}
