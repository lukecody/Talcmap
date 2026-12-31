// The live overlay: binds the pure scene renderer to the app's signals and patches the SVG when
// something changes. A pure pan (same zoom, same everything else) moves the whole drawing with one
// transform; anything else re-renders the scene and patches only the nodes that differ.

import { effect } from '@preact/signals';
import { findItem, isUnit } from '@talcmap/core';
import type { Projection, SceneInput } from '../overlay/index.js';
import { mountScene, num, renderScene, sceneContext } from '../overlay/index.js';
import { sceneInput } from '../map/view.js';
import { canEdit, pin, reducedMotion, selectedId, selection, toolId } from '../state/ui.js';
import { activeTool } from '../tools/registry.js';

/** Counters for the overlay's work, read by the performance test. */
export const overlayStats = {
  /** Full scene renders. */
  full: 0,
  /** Pans handled by moving the drawing. */
  fast: 0,
  /** Milliseconds the last full render took, scene and DOM patch together. */
  lastMs: 0,
  /** The longest full render since the counters were reset. */
  maxMs: 0,
  /** Total milliseconds in full renders. */
  totalMs: 0,
  /** Total milliseconds in fast pans. */
  fastMs: 0,
  /** DOM nodes rewritten by the last full render. */
  rewritten: 0,
};

/** Zeroes {@link overlayStats}. */
export function resetOverlayStats(): void {
  Object.assign(overlayStats, {
    full: 0,
    fast: 0,
    lastMs: 0,
    maxMs: 0,
    totalMs: 0,
    fastMs: 0,
    rewritten: 0,
  });
}

const PIN =
  '<path d="M0 0C-3-7-9-10-9-16a9 9 0 0 1 18 0c0 6-6 9-9 16z" fill="#2f62d9" stroke="#fff" stroke-width="2"/><circle cx="0" cy="-16" r="3.2" fill="#fff"/>';

/** The scene the editor is showing, or null before the map has a projection. */
export function liveSceneInput(): SceneInput | null {
  const input = sceneInput();
  if (!input) return null;
  return {
    ...input,
    // Dots to reshape with show on one selected item at a time; a group only moves.
    handles: toolId.value === 'select' && canEdit() && selection.value.length === 1,
  };
}

/**
 * Draws the plan into `sceneRoot` and work in progress into `draftRoot`, and keeps both up to
 * date. Returns a function that stops.
 */
export function attachOverlay(sceneRoot: SVGGElement, draftRoot: SVGGElement): () => void {
  const mount = mountScene(sceneRoot);
  let drawn: (Omit<SceneInput, 'projection'> & { projection: Projection }) | null = null;

  const stopScene = effect(() => {
    const input = liveSceneInput();
    if (!input) {
      mount.clear();
      drawn = null;
      return;
    }
    const started = performance.now();
    const p = input.projection;
    const same =
      drawn !== null &&
      !p.perspectiveZoom &&
      !drawn.projection.perspectiveZoom &&
      drawn.board === input.board &&
      drawn.phase === input.phase &&
      drawn.symbols === input.symbols &&
      drawn.baseLabels === input.baseLabels &&
      drawn.displayMode === input.displayMode &&
      drawn.selection === input.selection &&
      drawn.handles === input.handles &&
      drawn.projection.zoom === p.zoom &&
      drawn.projection.width === p.width &&
      drawn.projection.height === p.height;
    if (same && drawn) {
      // Web Mercator at one zoom is the same scale everywhere, so a pan is exactly a shift.
      const anchor = drawn.projection.centre;
      const was = drawn.projection.project(anchor);
      const now = p.project(anchor);
      mount.offset(now[0] - was[0], now[1] - was[1]);
      overlayStats.fast++;
      overlayStats.fastMs += performance.now() - started;
      return;
    }
    mount.offset(0, 0);
    mount.update(renderScene(input));
    // Animate the symbol inside the positioned group, leaving map projection and hit testing
    // alone. Never replay an entrance on camera changes, drags, phase changes or initial load.
    if (drawn && drawn.board.id === input.board.id) {
      const items = input.board.items;
      if (items.length === drawn.board.items.length + 1 && toolId.peek() === 'unit') {
        const placed = items.at(-1);
        if (placed && isUnit(placed)) {
          const symbol = sceneRoot.querySelector(`[data-key="i:${CSS.escape(placed.id)}"] > svg`);
          symbol?.classList.add('t-placed');
        }
      }
      if (drawn.selection !== input.selection && !reducedMotion()) {
        const id = selectedId.peek();
        const selected = id && findItem(input.board, id);
        if (selected && isUnit(selected)) {
          sceneRoot
            .querySelector('[data-key="selection"]')
            ?.animate({ opacity: [0, 1] }, { duration: 160, easing: 'ease-out' });
        }
      }
    }
    drawn = input;
    const took = performance.now() - started;
    overlayStats.full++;
    overlayStats.lastMs = took;
    overlayStats.totalMs += took;
    overlayStats.maxMs = Math.max(overlayStats.maxMs, took);
    overlayStats.rewritten = mount.rewritten;
  });

  const stopDraft = effect(() => {
    const input = liveSceneInput();
    if (!input) {
      draftRoot.innerHTML = '';
      return;
    }
    let markup = canEdit() ? (activeTool()?.draft?.(sceneContext(input)) ?? '') : '';
    const at = pin.value;
    if (at) {
      const [x, y] = input.projection.project(at);
      markup += `<g transform="translate(${num(x)} ${num(y)})">${PIN}</g>`;
    }
    draftRoot.innerHTML = markup;
  });

  return () => {
    stopScene();
    stopDraft();
    mount.clear();
    draftRoot.innerHTML = '';
  };
}
