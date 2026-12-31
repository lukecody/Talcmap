// What the user is looking at and doing, as signals. Nothing here is saved in the board.

import { computed, signal } from '@preact/signals';
import type { LonLat, Point } from '@talcmap/core';

/** Which screen is showing: the board library or the editor. */
export const screen = signal<'loading' | 'home' | 'editor'>('loading');

/** macOS exposes this through AppKit even when WebKit lacks the media query. */
export const nativeReducedTransparency = signal(false);

/** Id of the active tool. */
export const toolId = signal('select');

/** Ids of the selected items. */
export const selection = signal<string[]>([]);

/** The one selected item, when exactly one is selected. */
export const selectedId = computed(() =>
  selection.value.length === 1 ? selection.value[0]! : null,
);

/** Id of the phase showing. */
export const phaseId = signal('');

/** Set while one phase slides into the next: where it started and how far it has got (0 to 1). */
export const tween = signal<{ from: string; t: number } | null>(null);

/** True while the phases are playing by themselves. */
export const playing = signal(false);

/** True in brief mode: the map takes over and each phase shows its caption. */
export const brief = signal(false);

/** True in the Talc Pack viewer: nothing can be edited, ever. */
export const viewOnly = signal(false);

/** True when the board may be edited now: not in brief mode and not in a viewer. */
export function canEdit(): boolean {
  return !brief.value && !viewOnly.value;
}

/** True when the side panel is open on a narrow window. */
export const sideOpen = signal(false);

/** Screen position for the coordinate readout, reprojected even on a stationary pointer. */
export const readoutPixel = signal<Point | null>(null);

/** Last ground position used by drawing tools. */
export const cursor = signal<LonLat | null>(null);

/** A pin dropped by search. */
export const pin = signal<LonLat | null>(null);

/** The item under the pointer and where the pointer is, for the hover tip. */
export const hover = signal<{ id: string; x: number; y: number } | null>(null);

/** Whether the board on screen has reached storage. */
export const saveState = signal<'saved' | 'saving' | 'failed'>('saved');

/** Selects one item, or nothing. */
export function select(id: string | null): void {
  const next = id ? [id] : [];
  if (next.length !== selection.value.length || next[0] !== selection.value[0])
    selection.value = next;
  if (id) pin.value = null;
}

/** True when the user asked the system for less motion. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
