// A raster picture of a real-world map for a given piece of ground, drawn by a second MapLibre
// map that is never shown. Exports, library previews and Talc Packs use it in place of the live
// map: a Talc Pack has no MapLibre and no tiles, only this picture.

import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import type { Bounds } from '@talcmap/core';
import { lonLatToWorldPixel, worldPixelToLonLat } from '@talcmap/core';
import type { ImageBase } from '../../overlay/index.js';
import { mercatorSize } from './extent.js';

/** What to draw. */
export interface SnapshotOptions {
  /** The style to draw with. */
  style: StyleSpecification;
  /** The ground to cover, exactly. */
  bounds: Bounds;
  /** Width of the picture in CSS pixels: labels and lines are drawn for this size. */
  width: number;
  /** Device pixels per CSS pixel. */
  scale: number;
  /** Credit line carried with the picture. */
  attribution: string;
  /** JPEG quality, 0 to 1. */
  quality?: number;
  /** Longest to wait for tiles, in milliseconds. */
  timeoutMs?: number;
}

/** The longest side a snapshot canvas may have, in device pixels. */
export const MAX_SNAPSHOT_PIXELS = 4096;

/** The CSS size, pixel ratio and zoom that draw `bounds` at about the size asked for. */
export function snapshotLayout(
  bounds: Readonly<Bounds>,
  width: number,
  scale: number,
): { width: number; height: number; scale: number; zoom: number; centre: [number, number] } {
  const size = mercatorSize(bounds);
  let w = Math.max(16, Math.round(width));
  let h = Math.max(16, Math.round((w * size.height) / size.width));
  // Keep the shape; shrink first the pixel ratio, then the picture, to fit the canvas limit.
  let ratio = Math.max(1, scale);
  const longest = Math.max(w, h);
  if (longest * ratio > MAX_SNAPSHOT_PIXELS) ratio = Math.max(1, MAX_SNAPSHOT_PIXELS / longest);
  if (longest * ratio > MAX_SNAPSHOT_PIXELS) {
    const shrink = MAX_SNAPSHOT_PIXELS / (longest * ratio);
    w = Math.floor(w * shrink);
    h = Math.floor(h * shrink);
  }
  const a = lonLatToWorldPixel([bounds[0], bounds[3]], 0);
  const b = lonLatToWorldPixel([bounds[2], bounds[1]], 0);
  const centre = worldPixelToLonLat([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 0);
  return { width: w, height: h, scale: ratio, zoom: Math.log2(w / size.width), centre };
}

/** Draws the map for `bounds` and returns it as a static image base (a JPEG data URL). */
export async function renderSnapshot(options: SnapshotOptions): Promise<ImageBase> {
  const layout = snapshotLayout(options.bounds, options.width, options.scale);
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = `position:fixed;left:-100000px;top:0;width:${layout.width}px;height:${layout.height}px;pointer-events:none;visibility:hidden`;
  document.body.append(holder);
  const map = new maplibregl.Map({
    container: holder,
    style: options.style,
    center: layout.centre,
    zoom: layout.zoom,
    interactive: false,
    attributionControl: false,
    maplibreLogo: false,
    maxPitch: 0,
    renderWorldCopies: false,
    fadeDuration: 0,
    pixelRatio: layout.scale,
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
    trackResize: false,
  });
  try {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, options.timeoutMs ?? 15_000);
      map.once('idle', () => {
        clearTimeout(timer);
        resolve();
      });
      // A style that cannot load at all still yields its background.
      map.on('error', () => undefined);
    });
    const canvas = map.getCanvas();
    return {
      kind: 'image',
      src: canvas.toDataURL('image/jpeg', options.quality ?? 0.86),
      width: canvas.width,
      height: canvas.height,
      bounds: [...options.bounds] as Bounds,
      background: '#f7f8f7',
      ...(options.attribution ? { attribution: options.attribution } : {}),
      // Beyond about twice the picture's own scale it is only blur.
      maxZoom: layout.zoom + Math.log2(layout.scale) + 1.2,
    };
  } finally {
    map.remove();
    holder.remove();
  }
}
