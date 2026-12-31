// Finding what changed between two drawings of a symbol: the box around every pixel that
// differs. The builder uses it to point at the part of the drawing a part of the code controls.
// Pure: it works on raw RGBA pixels, however they were made.

/** A rectangle in pixels. */
export interface Box {
  /** Left edge. */
  x: number;
  /** Top edge. */
  y: number;
  /** Width. */
  w: number;
  /** Height. */
  h: number;
}

/**
 * The smallest box holding every pixel that differs between two RGBA images of the same size,
 * or null when they look the same. `tolerance` is how far any one channel may differ (0 to 255)
 * before a pixel counts, which ignores the faint differences anti-aliasing makes.
 */
export function diffBox(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  width: number,
  height: number,
  tolerance = 40,
): Box | null {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const differs =
        Math.abs(a[i]! - b[i]!) > tolerance ||
        Math.abs(a[i + 1]! - b[i + 1]!) > tolerance ||
        Math.abs(a[i + 2]! - b[i + 2]!) > tolerance ||
        Math.abs(a[i + 3]! - b[i + 3]!) > tolerance;
      if (!differs) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** A box grown by `pad` pixels on every side and kept inside an area of the given size. */
export function padBox(box: Box, pad: number, width: number, height: number): Box {
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  return {
    x,
    y,
    w: Math.min(width, box.x + box.w + pad) - x,
    h: Math.min(height, box.y + box.h + pad) - y,
  };
}
