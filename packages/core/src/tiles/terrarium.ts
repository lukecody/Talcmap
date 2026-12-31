// Terrarium elevation tiles: a picture whose red, green and blue channels spell a height in
// metres. Mapterhorn and the AWS open terrain tiles both use it.

/** The height in metres that one terrarium pixel encodes. */
export function terrariumHeight(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/** The red, green and blue values that encode a height (to 1/256 m), for making test tiles. */
export function terrariumEncode(height: number): [r: number, g: number, b: number] {
  const v = Math.max(0, Math.min(65535.996, height + 32768));
  const whole = Math.floor(v);
  return [whole >> 8, whole & 255, Math.min(255, Math.round((v - whole) * 256))];
}

/** A decoded elevation tile: `size` by `size` heights in metres, row by row from the north-west. */
export interface HeightTile {
  /** Pixels along one side. */
  size: number;
  /** Heights in metres, row-major from the top-left corner. */
  heights: Float32Array;
}

/**
 * Decodes the pixels of a square terrarium tile (RGBA bytes, as a canvas gives them) into
 * heights. Throws when the byte count does not match a square picture.
 */
export function decodeTerrarium(rgba: Uint8Array | Uint8ClampedArray, size: number): HeightTile {
  if (rgba.length !== size * size * 4) {
    throw new RangeError(
      `Expected ${size * size * 4} bytes for a ${size} px tile, got ${rgba.length}`,
    );
  }
  const heights = new Float32Array(size * size);
  for (let i = 0, j = 0; i < heights.length; i++, j += 4) {
    heights[i] = terrariumHeight(rgba[j]!, rgba[j + 1]!, rgba[j + 2]!);
  }
  return { size, heights };
}
