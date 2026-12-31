// Decoding elevation tiles in the browser: image bytes in, heights in metres out, with a small
// cache so profiles and grids do not decode the same tile twice.

import type { HeightTile, Lru } from '@talcmap/core';
import { createLru, decodeTerrarium } from '@talcmap/core';
import { resolveTile } from './resolver.js';

/** Decodes a terrarium tile picture (PNG or WebP bytes) into heights. */
export async function decodeDemImage(bytes: Uint8Array): Promise<HeightTile> {
  const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>]), {
    // The colours are numbers: no colour management, no premultiplying.
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  try {
    const size = bitmap.width;
    const canvas =
      typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(size, size)
        : Object.assign(document.createElement('canvas'), { width: size, height: size });
    const g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null =
      canvas instanceof HTMLCanvasElement
        ? canvas.getContext('2d', { willReadFrequently: true })
        : canvas.getContext('2d', { willReadFrequently: true });
    if (!g) throw new Error('This browser cannot read elevation tiles.');
    g.drawImage(bitmap, 0, 0);
    return decodeTerrarium(g.getImageData(0, 0, size, size).data, size);
  } finally {
    bitmap.close();
  }
}

/** How many decoded tiles are kept: 512 px tiles are 1 MB each. */
const CACHE_TILES = 32;

let cache: Lru<string, Promise<HeightTile | null>> = createLru(CACHE_TILES);

/** A decoded elevation tile through the resolver, cached. Null when there is none. */
export function demTile(z: number, x: number, y: number): Promise<HeightTile | null> {
  const key = `${z}/${x}/${y}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = resolveTile('dem', z, x, y).then(
      (tile) => (tile.bytes ? decodeDemImage(tile.bytes) : null),
      () => null,
    );
    cache.set(key, pending);
  }
  return pending;
}

/** Forgets decoded tiles (after packs or settings change). */
export function clearDemCache(): void {
  cache = createLru(CACHE_TILES);
}
