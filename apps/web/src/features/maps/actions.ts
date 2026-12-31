// What the maps UI does to boards: making one on a chosen map, and changing the map of the open
// board. Kept apart from the components so commands and dialogs share them.

import { batch } from '@preact/signals';
import type { Basemap } from '@talcmap/core';
import { addAndShow } from '../../app/session.js';
import { openBasemap } from '../../map/basemaps.js';
import { basemap, camera, projection } from '../../map/view.js';
import { fitView } from '../../overlay/index.js';
import { committedBoard, edit } from '../../state/board.js';
import { toast } from '../../ui/index.js';
import { newPresetBoard } from '../talcs/presets.js';
import { PACK_STYLE, packOfStyle } from './provider.js';
import type { PackManifest } from './packs/types.js';

/** A new empty board on the Training Area. */
export function newTrainingAreaBoard(): Promise<void> {
  return addAndShow(newPresetBoard());
}

/** A new empty board on the real world. */
export function newWorldBoard(): Promise<void> {
  return addAndShow(newPresetBoard({ basemap: { kind: 'world' } }));
}

const mapKeys = new WeakMap<Basemap, string>();

/** A stable word for a basemap, to tell when a board's map has changed. */
export function basemapKey(map: Basemap): string {
  // Board edits share an immutable basemap. Avoid serialising a multi-megabyte scan per edit.
  let key = mapKeys.get(map);
  if (key === undefined) {
    key = JSON.stringify(map);
    mapKeys.set(map, key);
  }
  return key;
}

/** Opens the basemap the open board now asks for and shows it. */
export async function reopenBasemap(): Promise<void> {
  const instance = await openBasemap(committedBoard.peek());
  batch(() => {
    basemap.peek()?.dispose?.();
    basemap.value = instance;
  });
}

/**
 * Changes the map the open board is drawn on. One undo step. Switching styles on the built-in world map
 * keeps the current view. Other maps open at their own extent.
 */
export function changeMap(next: Basemap): void {
  if (basemapKey(committedBoard.peek().basemap) === basemapKey(next)) return;
  edit((b) => {
    const p = projection.peek();
    const builtin = (map: Basemap) => map.kind === 'world' && packOfStyle(map) === null;
    if (p && builtin(b.basemap) && builtin(next))
      return { ...b, basemap: next, view: { centre: p.centre, zoom: p.zoom } };
    const { view: _view, ...rest } = b;
    return { ...rest, basemap: next };
  });
  // The keeper (ui/Keeper.tsx) sees the change and reopens the map; undo goes the same way.
}

/** The basemap entry for an imported map. */
export function packBasemap(pack: PackManifest): Basemap {
  return { kind: 'world', style: `${PACK_STYLE}${pack.id}` };
}

/** Moves the view to show a pack's ground. Returns false when no map is open. */
export function showGround(bounds: PackManifest['bounds']): boolean {
  const p = projection.peek();
  const cam = camera();
  if (!p || !cam) return false;
  cam.jumpTo(fitView(bounds, p.width, p.height, 1.25));
  return true;
}

/** Runs something that may fail and says so in a toast. */
export async function attempt<T>(what: string, run: () => Promise<T>): Promise<T | undefined> {
  try {
    return await run();
  } catch (error) {
    toast(`${what}: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}
