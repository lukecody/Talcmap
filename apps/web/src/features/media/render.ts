import { boardPicture, pictureProjection } from '../../io/picture.js';
import { inlineFontCss, svgImage } from '../../io/raster.js';
import type { ExportContext } from '../../io/registry.js';
import { viewBounds } from '../../overlay/index.js';
import type { PhaseView, Projection } from '../../overlay/index.js';
import { prepareSymbols } from '../../state/symbols.js';

/** Fit the current view inside a new frame without cropping the plan on portrait screens. */
export function fitted(ctx: ExportContext, width: number, height: number): Projection {
  return pictureProjection(
    ctx.projection ? viewBounds(ctx.projection) : ctx.basemap.bounds,
    width,
    height,
  );
}

/** Take a single basemap snapshot. Project every phase on exactly that same ground. */
export async function renderer(ctx: ExportContext, projection: Projection, scale: number) {
  const [base, css] = await Promise.all([
    ctx.basemap.snapshot({
      bounds: viewBounds(projection),
      width: projection.width,
      height: projection.height,
      scale,
    }),
    inlineFontCss(),
    prepareSymbols(),
  ]);
  return (phaseId: string, tween?: PhaseView['tween']) =>
    svgImage(
      boardPicture({
        board: ctx.board,
        base,
        projection,
        phaseId,
        tween,
        pixelRatio: scale,
        symbols: ctx.symbols,
        css,
      }),
    );
}

/** A reusable opaque drawing surface. */
export function surface(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', { alpha: false });
  if (!g) throw new Error('This device could not create the picture.');
  return g;
}

/** A one-line caption. Avoid squashing long strings into illegible text. */
export function line(
  g: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  width: number,
): void {
  const text = value.replace(/\s+/g, ' ').trim();
  if (g.measureText(text).width <= width) {
    g.fillText(text, x, y);
    return;
  }
  let lo = 0,
    hi = text.length;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (g.measureText(text.slice(0, mid) + '…').width <= width) lo = mid;
    else hi = mid;
  }
  g.fillText(text.slice(0, lo) + '…', x, y);
}
