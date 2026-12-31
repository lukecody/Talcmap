// The topographic style's icons, drawn in code so there is no sprite file to fetch. MapLibre
// asks for a sprite as an index (JSON) and a picture (PNG); both are made here on demand and
// served through the `talc://` protocol.

import { PALETTE } from './palette.js';

interface Icon {
  /** Width and height in CSS pixels. */
  size: number;
  /** Draws it into a `size` by `size` box. */
  draw(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void;
}

const ICONS: Record<string, Icon> = {
  // A summit: a small solid triangle.
  peak: {
    size: 12,
    draw(g) {
      g.beginPath();
      g.moveTo(6, 1.6);
      g.lineTo(10.6, 10);
      g.lineTo(1.4, 10);
      g.closePath();
      g.fillStyle = PALETTE.peak;
      g.fill();
      g.lineJoin = 'round';
      g.lineWidth = 1;
      g.strokeStyle = PALETTE.halo;
      g.stroke();
    },
  },
  // A railway station: a small square.
  station: {
    size: 10,
    draw(g) {
      g.fillStyle = PALETTE.halo;
      g.fillRect(1, 1, 8, 8);
      g.fillStyle = PALETTE.rail;
      g.fillRect(2.2, 2.2, 5.6, 5.6);
    },
  },
  // An airfield: a circle with a runway bar.
  airfield: {
    size: 14,
    draw(g) {
      g.beginPath();
      g.arc(7, 7, 5.2, 0, Math.PI * 2);
      g.fillStyle = PALETTE.halo;
      g.fill();
      g.lineWidth = 1.3;
      g.strokeStyle = PALETTE.labelMinor;
      g.stroke();
      g.beginPath();
      g.moveTo(4.2, 9.8);
      g.lineTo(9.8, 4.2);
      g.lineWidth = 1.8;
      g.stroke();
    },
  },
};

const NAMES = Object.keys(ICONS);
const PAD = 2;

/** The sprite index MapLibre reads: where each icon is in the picture. */
export function spriteIndex(
  ratio: number,
): Record<string, { x: number; y: number; width: number; height: number; pixelRatio: number }> {
  const out: ReturnType<typeof spriteIndex> = {};
  let x = PAD;
  for (const name of NAMES) {
    const size = ICONS[name]!.size;
    out[name] = {
      x: x * ratio,
      y: PAD * ratio,
      width: size * ratio,
      height: size * ratio,
      pixelRatio: ratio,
    };
    x += size + PAD;
  }
  return out;
}

/** The sprite picture as PNG bytes. */
export async function spriteImage(ratio: number): Promise<ArrayBuffer> {
  const width = NAMES.reduce((sum, name) => sum + ICONS[name]!.size + PAD, PAD);
  const height = Math.max(...NAMES.map((name) => ICONS[name]!.size)) + PAD * 2;
  const offscreen = typeof OffscreenCanvas === 'function';
  const canvas = offscreen
    ? new OffscreenCanvas(width * ratio, height * ratio)
    : Object.assign(document.createElement('canvas'), {
        width: width * ratio,
        height: height * ratio,
      });
  const g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null =
    canvas instanceof HTMLCanvasElement ? canvas.getContext('2d') : canvas.getContext('2d');
  if (!g) throw new Error('This browser cannot draw the map icons.');
  let x = PAD;
  for (const name of NAMES) {
    const icon = ICONS[name]!;
    g.save();
    g.scale(ratio, ratio);
    g.translate(x, PAD);
    icon.draw(g);
    g.restore();
    x += icon.size + PAD;
  }
  const blob =
    canvas instanceof HTMLCanvasElement
      ? await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), 'image/png'),
        )
      : await canvas.convertToBlob({ type: 'image/png' });
  return blob.arrayBuffer();
}
