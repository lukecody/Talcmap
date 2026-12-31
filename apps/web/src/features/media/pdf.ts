// A single JPEG page is enough for print. The image fills a page of known physical dimensions.
import { zoomForMetresPerPixel } from '@talcmap/core';
import type { LonLat } from '@talcmap/core';
import { canvasBlob } from '../../io/raster.js';
import type { ExportContext } from '../../io/registry.js';
import { mercatorProjection } from '../../overlay/index.js';
import { fitted, line, renderer, surface } from './render.js';

const PX_PER_MM = 4;
const RESOLUTION = 2.5;

/** Landscape sheet with 10 mm margins and 12 mm each for header and footer. */
export function sheetLayout(centre: LonLat, a3: boolean, scale50: boolean) {
  const width = a3 ? 420 : 297;
  const height = a3 ? 297 : 210;
  const denominator = scale50 ? 50000 : 25000;
  const zoom = zoomForMetresPerPixel(centre[1], denominator / 1000 / PX_PER_MM);
  const projection = mercatorProjection(
    { centre, zoom },
    (width - 20) * PX_PER_MM,
    (height - 44) * PX_PER_MM,
  );
  return { width, height, denominator, projection };
}

/** Assemble a PDF 1.4 page. Track byte positions from Blob sizes, including raw JPEG data. */
export function pdfPage(
  jpeg: Blob,
  widthMm: number,
  heightMm: number,
  imageWidth: number,
  imageHeight: number,
): Blob {
  const width = ((widthMm * 72) / 25.4).toFixed(4);
  const height = ((heightMm * 72) / 25.4).toFixed(4);
  const draw = `q\n${width} 0 0 ${height} 0 0 cm\n/Sheet Do\nQ\n`;
  const chunks: Blob[] = [new Blob(['%PDF-1.4\n%', new Uint8Array([255, 255, 255, 255]), '\n'])];
  const xref = ['0000000000 65535 f '];
  let size = chunks[0]!.size;
  function object(...contents: BlobPart[]) {
    const block = new Blob([`${xref.length} 0 obj\n`, ...contents, '\nendobj\n']);
    chunks.push(block);
    xref.push(`${String(size).padStart(10, '0')} 00000 n `);
    size += block.size;
  }
  object('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>');
  object('<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  object(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Sheet 4 0 R >> >> /Contents 5 0 R >>`,
  );
  object(
    `<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`,
    jpeg,
    '\nendstream',
  );
  object(`<< /Length ${draw.length} >>\nstream\n${draw}endstream`);
  return new Blob(
    [
      ...chunks,
      `xref\n0 ${xref.length}\n${xref.join('\n')}\ntrailer\n<< /Size ${xref.length} /Root 1 0 R >>\nstartxref\n${size}\n%%EOF\n`,
    ],
    { type: 'application/pdf' },
  );
}

/** Render the current phase at a fixed ground scale at the centre of the sheet. */
export async function printSheet(ctx: ExportContext): Promise<Blob> {
  const centre = ctx.projection?.centre ?? fitted(ctx, 1200, 800).centre;
  const sheet = sheetLayout(centre, !!ctx.options.a3, !!ctx.options.scale50);
  const { width, height, projection, denominator } = sheet;
  const draw = await renderer(ctx, projection, RESOLUTION);
  const picture = await draw(ctx.phaseId);
  const g = surface(width * PX_PER_MM * RESOLUTION, height * PX_PER_MM * RESOLUTION);
  g.scale(RESOLUTION, RESOLUTION);
  const w = width * PX_PER_MM,
    h = height * PX_PER_MM;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(picture, 40, 88, projection.width, projection.height);
  g.strokeStyle = '#bbb';
  g.strokeRect(40, 88, projection.width, projection.height);
  g.fillStyle = '#101012';
  g.font = '600 20px Geist, sans-serif';
  line(g, ctx.board.title, 40, 68, w * 0.55);
  g.textAlign = 'right';
  g.font = '500 16px Geist, sans-serif';
  line(g, ctx.board.phases.find((p) => p.id === ctx.phaseId)?.name ?? '', w - 40, 68, w * 0.38);
  g.textAlign = 'left';
  g.font = '600 15px Geist, sans-serif';
  g.fillText('1:' + denominator.toLocaleString('en-GB') + ' at centre', 40, h - 55);
  g.font = '13px Geist, sans-serif';
  g.fillText('North up   ·   Print at actual size   ·   Check the 50 mm rule', 203, h - 55);
  const rule = 50 * PX_PER_MM;
  g.textAlign = 'right';
  g.fillText(`${denominator * 0.05} m`, w - 40 - rule - 14, h - 55);
  g.fillRect(w - 40 - rule, h - 60, rule, 2);
  for (let i = 0; i <= 5; i++) g.fillRect(w - 40 - rule + (i * rule) / 5 - 1, h - 65, 2, 12);
  const jpeg = await canvasBlob(g.canvas, 'image/jpeg', 0.96);
  if (jpeg.type !== 'image/jpeg') throw new Error('JPEG encoding is unavailable.');
  return pdfPage(jpeg, width, height, g.canvas.width, g.canvas.height);
}
