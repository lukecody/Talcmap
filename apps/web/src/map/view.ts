// The editor's one map view, as the rest of the app sees it: the current projection (a signal, so
// anything drawn over the map re-renders when the camera moves), the camera controller, the open
// basemap, and hit-testing against what is on screen. MapView.tsx fills these in.

import { computed, signal } from '@preact/signals';
import type { Point } from '@talcmap/core';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Hit, HitOptions, PhaseView, Projection, SceneInput } from '../overlay/index.js';
import { hitTest } from '../overlay/index.js';
import type { DisplayMode } from '../overlay/layout.js';
import { setting } from '../state/settings.js';
import { board } from '../state/board.js';
import { symbolSource } from '../state/symbols.js';
import { phaseId, selection, tween } from '../state/ui.js';
import type { BasemapInstance } from './basemaps.js';
import type { CameraController } from './camera.js';

/** The projection of the map as it is now. Null until the map has loaded and has a size. */
export const projection = signal<Projection | null>(null);

/** The basemap of the open board. Null while it is opening. */
export const basemap = signal<BasemapInstance | null>(null);

/** True once the map has drawn its first frame. */
export const mapReady = signal(false);

let controller: CameraController | null = null;

/** Installs the camera controller (MapView does this). */
export function setController(next: CameraController | null): void {
  controller = next;
}

/** The camera controller, or null before the map exists. */
export function camera(): CameraController | null {
  return controller;
}

let live: MapLibreMap | null = null;

/** Records the live MapLibre map (MapView does this). */
export function setLiveMap(next: MapLibreMap | null): void {
  live = next;
}

/**
 * The live MapLibre map, or null when no board is open. For features that must ask the map
 * itself something (what is drawn at a point, or to fetch its tiles again); move the camera
 * with {@link camera}, not with this.
 */
export function liveMap(): MapLibreMap | null {
  return live;
}

/** The source of unit symbol drawings (see state/symbols.ts). */
export const symbols = symbolSource;

/** Display density belongs to this device. It never changes the board or the exported file. */
export const displayMode = computed<DisplayMode>(() => {
  const value = setting<string>('map.displayMode').value;
  return value === 'balanced' || value === 'briefing' ? value : 'military';
});

/** The moment of the plan on screen. */
export const phaseView = computed<PhaseView>(() => {
  const t = tween.value;
  return t ? { phase: phaseId.value, tween: t } : { phase: phaseId.value };
});

/** What the overlay is drawing now, or null before the map is ready. */
export function sceneInput(): SceneInput | null {
  const p = projection.value;
  if (!p) return null;
  return {
    board: board.value,
    projection: p,
    phase: phaseView.value,
    symbols: symbols.value,
    displayMode: displayMode.value,
    baseLabels: basemap.value?.labels,
    selection: selection.value,
  };
}

/** What is under a point of the board, top-most first. */
export function hitAt(point: Readonly<Point>, options: HitOptions = {}): Hit | null {
  const input = sceneInput();
  return input ? hitTest(input, point, options) : null;
}
