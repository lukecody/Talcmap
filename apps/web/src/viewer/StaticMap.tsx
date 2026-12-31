// The Talc Pack's map: the static base drawn as SVG and moved with a plain pan and zoom. It
// stands where MapLibre stands in the editor and keeps the same `projection` signal up to date,
// so the overlay, the gestures and every widget work unchanged.

import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Camera } from '../map/camera.js';
import { createCameraController, limitsFor } from '../map/camera.js';
import { mapReady, projection, setController } from '../map/view.js';
import type { CameraView, StaticBase } from '../overlay/index.js';
import { baseNodes, fitView, mercatorProjection, mountScene } from '../overlay/index.js';
import { reducedMotion } from '../state/ui.js';

/** Props for {@link StaticMap}. */
export interface StaticMapProps {
  /** The picture of the map. */
  base: StaticBase;
  /** Closest zoom to offer. */
  maxZoom: number;
}

/** A static base map with pan and zoom. */
export function StaticMap({ base, maxZoom }: StaticMapProps): JSX.Element {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const mount = mountScene(el);
    let width = 1;
    let height = 1;
    let view: CameraView = { centre: [0, 0], zoom: 0 };
    const draw = (): void => {
      const p = mercatorProjection(view, width, height);
      mount.update(baseNodes(base, p, false));
      projection.value = p;
    };
    const camera: Camera = {
      projection: () => projection.peek(),
      jumpTo(next) {
        view = next;
        draw();
      },
      home: () => base.bounds,
      limits: () => limitsFor(base.bounds, width, height, maxZoom),
    };
    const controller = createCameraController(camera, { reducedMotion });
    setController(controller);
    const measure = (): void => {
      const box = el.getBoundingClientRect();
      const first = width === 1 && height === 1;
      width = Math.max(1, box.width);
      height = Math.max(1, box.height);
      if (first) view = fitView(base.bounds, width, height);
      draw();
      controller.resized();
      mapReady.value = true;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      setController(null);
      projection.value = null;
      mapReady.value = false;
      mount.clear();
    };
  }, [base, maxZoom]);
  return (
    <svg
      class="t-map t-static"
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ background: base.background ?? '#eceef1' }}
    />
  );
}
