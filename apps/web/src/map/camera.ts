// Camera control that does not care what draws the map. The editor's camera is MapLibre
// (MapView.tsx); the Talc Pack viewer's is a signal. Panning, zooming about a point, fitting and
// flying are the same code for both.

import type { Bounds, LonLat, Point } from '@talcmap/core';
import { easeInOut } from '@talcmap/core';
import type { CameraLimits, CameraView, Projection } from '../overlay/index.js';
import { clampView, fitView, mercatorProjection, panView, zoomView } from '../overlay/index.js';

/** The least a camera must do. */
export interface Camera {
  /** The projection of the view as it is now, or null before the view has a size. */
  projection(): Projection | null;
  /** Moves the view at once. */
  jumpTo(view: CameraView): void;
  /** The ground a "fit" shows. */
  home(): Bounds;
  /** Zoom range and where the centre may go. */
  limits(): CameraLimits;
}

/** Camera movements built on a {@link Camera}. */
export interface CameraController {
  /** The camera being moved. */
  readonly camera: Camera;
  /** True while the view is the fitted one, so a resize should fit again. */
  readonly fitted: boolean;
  /** Drags the map by a number of pixels. */
  panBy(dx: number, dy: number): void;
  /** Zooms by a factor (above 1 is in) about a point of the view, the middle by default. */
  zoomBy(factor: number, around?: Readonly<Point>): void;
  /** Shows the whole home area. */
  fit(): void;
  /** Glides to a position. A fit can place its centre at a pixel clear of floating panels. */
  flyTo(centre: Readonly<LonLat>, zoom?: number, at?: Readonly<Point>): void;
  /** Jumps to a view, kept inside the limits. */
  jumpTo(view: CameraView): void;
  /** Call when the view changes size: re-fits if it was fitted. */
  resized(): void;
  /** Stops any flight. */
  stop(): void;
}

/** Options for {@link createCameraController}. */
export interface ControllerOptions {
  /** Return true to skip animation. */
  reducedMotion?: () => boolean;
}

/** Wraps a camera with the movements the app needs. */
export function createCameraController(
  camera: Camera,
  options: ControllerOptions = {},
): CameraController {
  let fitted = true;
  let flight = 0;
  const set = (view: CameraView): void => camera.jumpTo(clampView(view, camera.limits()));
  // A fit above a phone sheet may put the physical screen centre outside the map.
  // Let the next gesture move back in without snapping or drifting further out.
  const gestureLimits = (p: Projection): CameraLimits => {
    const limits = { ...camera.limits() };
    limits.minZoom = Math.min(limits.minZoom, p.zoom);
    if (limits.bounds) {
      const [w, s, e, n] = limits.bounds;
      const [lon, lat] = p.centre;
      limits.bounds = [Math.min(w, lon), Math.min(s, lat), Math.max(e, lon), Math.max(n, lat)];
    }
    return limits;
  };
  const stop = (): void => {
    flight++;
  };
  const controller: CameraController = {
    camera,
    get fitted() {
      return fitted;
    },
    panBy(dx, dy) {
      const p = camera.projection();
      if (!p) return;
      stop();
      fitted = false;
      camera.jumpTo(clampView(panView(p, dx, dy), gestureLimits(p)));
    },
    zoomBy(factor, around) {
      const p = camera.projection();
      if (!p) return;
      stop();
      fitted = false;
      const limits = gestureLimits(p);
      const next = zoomView(p, factor, around ?? [p.width / 2, p.height / 2], limits);
      camera.jumpTo(clampView(next, limits));
    },
    fit() {
      const p = camera.projection();
      if (!p) return;
      stop();
      set(fitView(camera.home(), p.width, p.height));
      fitted = true;
    },
    jumpTo(view) {
      stop();
      fitted = false;
      set(view);
    },
    flyTo(centre, zoom, at) {
      const p = camera.projection();
      if (!p) return;
      stop();
      fitted = false;
      const from: CameraView = { centre: p.centre, zoom: p.zoom };
      const limits = camera.limits();
      const to = clampView(
        { centre: [centre[0], centre[1]], zoom: zoom ?? from.zoom },
        at ? { ...limits, minZoom: 0 } : limits,
      );
      if (at) {
        // Clamp the point of interest first, then offset it at the actual zoom.
        const target = mercatorProjection(to, p.width, p.height);
        to.centre = target.unproject([p.width - at[0], p.height - at[1]]);
      }
      if (options.reducedMotion?.() || typeof requestAnimationFrame !== 'function') {
        camera.jumpTo(to);
        return;
      }
      const id = ++flight;
      const started = performance.now();
      const step = (now: number): void => {
        if (id !== flight) return;
        const t = Math.min(1, (now - started) / 550);
        const e = easeInOut(t);
        camera.jumpTo({
          centre: [
            from.centre[0] + (to.centre[0] - from.centre[0]) * e,
            from.centre[1] + (to.centre[1] - from.centre[1]) * e,
          ],
          zoom: from.zoom + (to.zoom - from.zoom) * e,
        });
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    resized() {
      if (fitted) controller.fit();
    },
    stop,
  };
  return controller;
}

/**
 * Zoom limits for a home area in a view of the given size: out to 1.6 times the fitted scale, in
 * to `closest` metres per pixel (0.5 by default), as the prototype allowed.
 */
export function limitsFor(
  home: Bounds,
  width: number,
  height: number,
  maxZoom: number,
  padDegrees = 0.0045,
): CameraLimits {
  const fit = fitView(home, width, height);
  return {
    minZoom: Math.min(maxZoom, fit.zoom - Math.log2(1.6)),
    maxZoom,
    bounds: [
      home[0] - padDegrees,
      home[1] - padDegrees,
      home[2] + padDegrees,
      home[3] + padDegrees,
    ],
  };
}
