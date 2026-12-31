// The map: MapLibre GL drawing the basemap, with its own gestures switched off. The camera is
// driven through map/camera.ts by the board's gesture router, so tools, touch and the Talc Pack
// viewer all behave the same way.

import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { BoardView } from '@talcmap/core';
import { attachTerrain } from '../features/maps/terrain.js';
import { fitView } from '../overlay/index.js';
import { reducedMotion } from '../state/ui.js';
import type { BasemapInstance } from './basemaps.js';
import type { Camera } from './camera.js';
import { createCameraController, limitsFor } from './camera.js';
import { maplibreProjection } from './maplibre-projection.js';
import { mapReady, projection, setController, setLiveMap } from './view.js';

// MapLibre 6 ships its worker as a separate module; the bundler gives us its address.
maplibregl.setWorkerUrl(workerUrl);

let current: maplibregl.Map | null = null;

/** The live MapLibre map, for tests and diagnostics. Null when no board is open. */
export function currentMap(): maplibregl.Map | null {
  return current;
}

/** Props for {@link MapView}. */
export interface MapViewProps {
  /** The basemap to show. Changing it rebuilds the map. */
  instance: BasemapInstance;
  /** A saved view to open at, instead of fitting the whole area. */
  view?: BoardView | undefined;
}

/** The MapLibre map filling its parent. */
export function MapView({ instance, view }: MapViewProps): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const size = (): [number, number] => [
      Math.max(1, el.clientWidth),
      Math.max(1, el.clientHeight),
    ];
    const start = view
      ? { centre: view.centre, zoom: view.zoom }
      : fitView(instance.bounds, ...size());
    const map = new maplibregl.Map({
      container: el,
      style: instance.style,
      center: start.centre,
      zoom: start.zoom,
      // Gestures are routed by the board (map/gestures.ts), not by MapLibre.
      interactive: false,
      attributionControl: false,
      maplibreLogo: false,
      // Only real maps with an elevation source can tilt. Keep north up.
      maxPitch: instance.style.sources.dem ? 60 : 0,
      pitchWithRotate: false,
      touchPitch: false,
      dragRotate: false,
      renderWorldCopies: false,
      fadeDuration: 0,
      minZoom: 0,
      maxZoom: 24,
    });
    current = map;
    setLiveMap(map);
    const camera: Camera = {
      projection: () => projection.peek(),
      jumpTo: (next) => map.jumpTo({ center: next.centre, zoom: next.zoom }),
      home: () => instance.bounds,
      limits: () =>
        instance.extent
          ? limitsFor(instance.extent, ...size(), instance.maxZoom, 0)
          : limitsFor(instance.bounds, ...size(), instance.maxZoom),
    };
    const controller = createCameraController(camera, { reducedMotion });
    const sync = (): void => {
      projection.value = maplibreProjection(map);
    };
    sync();
    setController(controller);
    if (view) controller.jumpTo(start);
    const detachTerrain = attachTerrain(map, instance.style, sync);
    map.on('move', sync);
    map.on('resize', () => {
      sync();
      controller.resized();
    });
    map.once('idle', () => {
      mapReady.value = true;
    });
    return () => {
      detachTerrain();
      current = null;
      setLiveMap(null);
      mapReady.value = false;
      setController(null);
      projection.value = null;
      map.remove();
    };
  }, [instance]);
  return <div class="t-map" ref={ref} aria-hidden="true" />;
}
