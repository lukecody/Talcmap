import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import type { Phase } from '@talcmap/core';
import type { ExportContext } from '../../io/registry.js';
import type { PhaseView } from '../../overlay/index.js';
import { fitted, line, renderer, surface } from './render.js';

interface Frame {
  index: number;
  tween?: PhaseView['tween'];
  delay: number;
}

/** Follow the brief in order. Allocate 900 ms inside each new phase to the unit movement. */
export function* timeline(phases: Phase[], duration: number): Generator<Frame> {
  for (let index = 0; index < phases.length; index++) {
    const previous = phases[index - 1];
    if (previous) {
      for (let step = 1; step <= 9; step++) {
        yield { index, tween: { from: previous.id, t: step / 10 }, delay: 100 };
      }
    }
    yield { index, delay: duration - (previous ? 900 : 0) };
  }
}

/** Draw only the board and the captions. No microphone, system audio or screen capture. */
export async function animation(ctx: ExportContext, gif: boolean): Promise<Blob> {
  const width = gif ? 960 : 1280;
  const height = (width * 9) / 16;
  const mapHeight = height - 76;
  const g = surface(width, height);
  const phases = ctx.board.phases;
  const frames = timeline(phases, ctx.options.slow ? 6000 : 3000);
  const draw = await renderer(ctx, fitted(ctx, width, mapHeight), 1);
  async function paint({ index, tween }: Frame) {
    const phase = phases[index]!;
    const image = await draw(phase.id, tween);
    g.drawImage(image, 0, 0, width, mapHeight);
    g.fillStyle = '#ffffff';
    g.fillRect(0, mapHeight, width, height - mapHeight);
    g.fillStyle = '#235cca';
    g.fillRect(0, mapHeight, (width * (index + 1)) / phases.length, 3);
    g.font = '600 20px Geist, sans-serif';
    g.fillStyle = '#151719';
    line(g, phase.name, 20, mapHeight + 32, width - 166);
    g.textAlign = 'right';
    g.font = '600 15px Geist, sans-serif';
    g.fillText(`Phase ${index}`, width - 20, mapHeight + 30);
    g.textAlign = 'left';
    g.fillStyle = '#52585d';
    g.font = '16px Geist, sans-serif';
    line(g, phase.note || ctx.board.title, 20, mapHeight + 59, width - 40);
  }
  if (!gif) return record(g, frames, paint);
  const encoder = GIFEncoder();
  for (const frame of frames) {
    await paint(frame);
    const pixels = g.getImageData(0, 0, width, height).data;
    const palette = quantize(pixels, 256, { format: 'rgb444' });
    encoder.writeFrame(applyPalette(pixels, palette, 'rgb444'), width, height, {
      palette,
      delay: frame.delay,
      repeat: 0,
    });
    // Let the browser process input and reclaim decoded SVGs between frames.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  encoder.finish();
  return new Blob([encoder.bytes()], { type: 'image/gif' });
}

const unsupported = 'Video recording is unavailable here. Choose Animated GIF instead.';

async function record(
  g: CanvasRenderingContext2D,
  frames: Generator<Frame>,
  paint: (frame: Frame) => Promise<void>,
): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined' || !g.canvas.captureStream) throw new Error(unsupported);
  const mimeType = ['video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
  if (!mimeType) throw new Error(unsupported);
  const stream = g.canvas.captureStream(20);
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5000000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    let failed = false;
    recorder.onerror = () => {
      failed = true;
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    for (const frame of frames) {
      const start = performance.now();
      await paint(frame);
      if (!frame.index) recorder.start();
      if (failed || recorder.state !== 'recording') throw new Error(unsupported);
      // Canvas capture records only painted frames. Keep painting through the hold so the
      // final caption remains visible for its full duration even in a single-phase movie.
      const end = (frame.tween ? start : performance.now()) + frame.delay;
      do {
        const remaining = end - performance.now();
        g.fillStyle = '#ffffff';
        g.fillRect(0, g.canvas.height - 1, 1, 1);
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, Math.min(100, remaining))));
      } while (performance.now() < end);
    }
    if (failed || recorder.state !== 'recording') throw new Error(unsupported);
    recorder.stop();
    await stopped;
    if (failed || !chunks.length) throw new Error(unsupported);
    return new Blob(chunks, { type: mimeType.split(';')[0] });
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}
