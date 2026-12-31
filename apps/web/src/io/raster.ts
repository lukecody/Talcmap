// Turning SVG pictures into pixels, in the browser. Kept apart from picture.ts, which is pure.

// The one copy of the font lives in the shared style guide.
import fontUrl from '../../../../style-guide/fonts/Geist.woff2?url';

let fontCss: Promise<string> | undefined;

/**
 * An `@font-face` rule with the bundled font inlined as a data URL. An SVG drawn into a canvas
 * cannot load fonts from files, so pictures carry the font inside them.
 */
export function inlineFontCss(): Promise<string> {
  fontCss ??= (async () => {
    try {
      const bytes = new Uint8Array(await (await fetch(fontUrl)).arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return `@font-face{font-family:Geist;src:url(data:font/woff2;base64,${btoa(binary)}) format("woff2");font-weight:100 900}`;
    } catch {
      return '';
    }
  })();
  return fontCss;
}

/** Loads SVG text as an image. */
export async function svgImage(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The picture could not be drawn.'));
      image.src = url;
    });
    return image;
  } finally {
    // The image has decoded by now; the URL is no longer needed.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** A canvas as a PNG (or JPEG) blob. */
export function canvasBlob(
  canvas: HTMLCanvasElement,
  type = 'image/png',
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be saved.'))),
      type,
      quality,
    );
  });
}
