// The one thing the overlay knows about the map: how positions turn into screen pixels.
// Nothing in overlay/ may import MapLibre. The editor supplies a MapLibre-backed Projection
// (map/maplibre-projection.ts); the Talc Pack viewer and the exporters use mercatorProjection.

import type { Bounds, LonLat, Point } from '@talcmap/core';
import {
  lonLatToWorldPixel,
  metresPerPixel as groundResolution,
  worldPixelToLonLat,
} from '@talcmap/core';

/** Turns positions into CSS pixels within one view, and back. North is always up. */
export interface Projection {
  /** `[x, y]` in CSS pixels from the top-left corner of the view. */
  project(p: Readonly<LonLat>): Point;
  /** The position under a pixel of the view. */
  unproject(xy: Readonly<Point>): LonLat;
  /** Ground metres covered by one CSS pixel, at a position (the centre of the view by default). */
  metresPerPixel(at?: Readonly<LonLat>): number;
  /** Pitched terrain needs perspective-aware projection and zoom anchoring. */
  perspectiveZoom?(at: Readonly<Point>, zoom: number): CameraView;
  /** View width in CSS pixels. */
  readonly width: number;
  /** View height in CSS pixels. */
  readonly height: number;
  /** Zoom level on the MapLibre scale (512-pixel tiles). */
  readonly zoom: number;
  /** The position at the middle of the view. */
  readonly centre: LonLat;
}

/** Where a camera looks: the position at the middle of the view and the zoom level. */
export interface CameraView {
  /** Centre of the view. */
  centre: LonLat;
  /** Zoom level on the MapLibre scale (512-pixel tiles). */
  zoom: number;
}

/** A plain north-up Web Mercator projection for a view of the given size. */
export function mercatorProjection(view: CameraView, width: number, height: number): Projection {
  const { zoom } = view;
  const centre: LonLat = [view.centre[0], view.centre[1]];
  const c = lonLatToWorldPixel(centre, zoom);
  const ox = c[0] - width / 2;
  const oy = c[1] - height / 2;
  return {
    width,
    height,
    zoom,
    centre,
    project(p) {
      const w = lonLatToWorldPixel(p, zoom);
      return [w[0] - ox, w[1] - oy];
    },
    unproject(xy) {
      return worldPixelToLonLat([xy[0] + ox, xy[1] + oy], zoom);
    },
    metresPerPixel(at) {
      return groundResolution((at ?? centre)[1], zoom);
    },
  };
}

/**
 * The view that shows the whole of `bounds` in a view of the given size. `margin` above 1 leaves
 * room around it (1.04 is the prototype's 4 %).
 */
export function fitView(bounds: Bounds, width: number, height: number, margin = 1.04): CameraView {
  const tl = lonLatToWorldPixel([bounds[0], bounds[3]], 0);
  const br = lonLatToWorldPixel([bounds[2], bounds[1]], 0);
  const w = Math.max(br[0] - tl[0], 1e-12);
  const h = Math.max(br[1] - tl[1], 1e-12);
  const scale = Math.min(Math.max(width, 1) / w, Math.max(height, 1) / h) / margin;
  return {
    centre: worldPixelToLonLat([(tl[0] + br[0]) / 2, (tl[1] + br[1]) / 2], 0),
    zoom: Math.log2(scale),
  };
}

/** How far a camera may go. */
export interface CameraLimits {
  /** Furthest out. */
  minZoom: number;
  /** Closest in. */
  maxZoom: number;
  /** The centre of the view is kept inside this box. */
  bounds?: Bounds;
}

/** Brings a view back inside the limits. */
export function clampView(view: CameraView, limits: CameraLimits): CameraView {
  const zoom = Math.min(limits.maxZoom, Math.max(limits.minZoom, view.zoom));
  let [lon, lat] = view.centre;
  if (limits.bounds) {
    lon = Math.min(limits.bounds[2], Math.max(limits.bounds[0], lon));
    lat = Math.min(limits.bounds[3], Math.max(limits.bounds[1], lat));
  }
  return { centre: [lon, lat], zoom };
}

/** The view after dragging the content by a number of pixels (the map follows the pointer). */
export function panView(projection: Projection, dx: number, dy: number): CameraView {
  return {
    centre: projection.unproject([projection.width / 2 - dx, projection.height / 2 - dy]),
    zoom: projection.zoom,
  };
}

/**
 * The view after zooming by `factor` (above 1 zooms in) while the position under `around` stays
 * under it. `limits` stops the zoom at its ends without sliding the map.
 */
export function zoomView(
  projection: Projection,
  factor: number,
  around: Readonly<Point>,
  limits?: CameraLimits,
): CameraView {
  let zoom = projection.zoom + Math.log2(factor);
  if (limits) zoom = Math.min(limits.maxZoom, Math.max(limits.minZoom, zoom));
  if (projection.perspectiveZoom) return projection.perspectiveZoom(around, zoom);
  const anchor = projection.unproject(around);
  const w = lonLatToWorldPixel(anchor, zoom);
  const centre = worldPixelToLonLat(
    [w[0] - (around[0] - projection.width / 2), w[1] - (around[1] - projection.height / 2)],
    zoom,
  );
  return { centre, zoom };
}

/** The positions at the corners of a view, as `[west, south, east, north]`. */
export function viewBounds(projection: Projection): Bounds {
  const tl = projection.unproject([0, 0]);
  const br = projection.unproject([projection.width, projection.height]);
  return [tl[0], br[1], br[0], tl[1]];
}
