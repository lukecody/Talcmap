// Operations on several items at once: move, copy, paste, lock and change the stacking order.
// Like every board operation these return a new board and leave the one given untouched.

import { newId } from '../doc/ids.js';
import { findItem, translateItem } from '../doc/ops.js';
import type { Board, Item } from '../doc/types.js';
import { isGraphic, isInk, isLabel, isUnit } from '../doc/types.js';
import { offsetLonLat } from '../geo/local.js';
import type { LonLat } from '../geo/types.js';

/** True when an item is locked: it can be selected and read about, but not changed on the map. */
export function isLocked(item: Item): boolean {
  return (item as Record<string, unknown>)['locked'] === true;
}

/** Locks or unlocks items. */
export function setLocked(board: Board, ids: readonly string[], locked: boolean): Board {
  const wanted = new Set(ids);
  let changed = false;
  const items = board.items.map((item) => {
    if (!wanted.has(item.id) || isLocked(item) === locked) return item;
    changed = true;
    const { locked: _was, ...rest } = item as Item & { locked?: unknown };
    return locked ? { ...rest, locked: true } : rest;
  });
  return changed ? { ...board, items } : board;
}

/** Moves several items by the same amount. Units move in the phase given. */
export function translateItems(
  board: Board,
  ids: readonly string[],
  dLon: number,
  dLat: number,
  phaseId?: string,
): Board {
  let next = board;
  for (const id of ids) next = translateItem(next, id, dLon, dLat, phaseId);
  return next;
}

/** An item moved by metres east and north, every position it holds. Unknown kinds come back as they are. */
export function shiftedItem(item: Item, east: number, north: number): Item {
  const shift = (p: Readonly<LonLat>): LonLat => offsetLonLat(p, east, north);
  if (isUnit(item)) {
    const pos: Record<string, LonLat | null> = {};
    for (const [phase, p] of Object.entries(item.pos)) pos[phase] = p ? shift(p) : null;
    return { ...item, pos };
  }
  if (isLabel(item)) return { ...item, at: shift(item.at) };
  if (isGraphic(item) || isInk(item)) return { ...item, pts: item.pts.map(shift) };
  return item;
}

/** Options for {@link pasteItems}. */
export interface PasteOptions {
  /** How far east of where they were to put the copies, in metres. Defaults to 260. */
  east?: number;
  /** How far north, in metres. Defaults to -160 (south). */
  north?: number;
  /** Ids for the copies, in order. Random where absent. */
  ids?: readonly string[];
}

/**
 * Adds copies of items to the top of the board, set a little to one side. Copies whose talc is
 * not on this board (pasted from another) go on the active talc. Returns the board and the ids
 * of the copies.
 */
export function pasteItems(
  board: Board,
  items: readonly Item[],
  options: PasteOptions = {},
): { board: Board; ids: string[] } {
  const east = options.east ?? 260;
  const north = options.north ?? -160;
  const taken = new Set(board.items.map((item) => item.id));
  const talcs = new Set(board.talcs.map((talc) => talc.id));
  const added: Item[] = [];
  items.forEach((item, i) => {
    let id = options.ids?.[i] ?? newId();
    while (taken.has(id)) id = newId();
    taken.add(id);
    const copy = shiftedItem(structuredClone<Item>(item), east, north);
    const { locked: _locked, ...rest } = copy as Item & { locked?: unknown };
    const talc = typeof copy.talc === 'string' && talcs.has(copy.talc) ? copy.talc : board.active;
    added.push({ ...rest, id, talc });
  });
  if (!added.length) return { board, ids: [] };
  const shown = new Set<unknown>(added.map((item) => item.talc));
  const boardTalcs = board.talcs.some((talc) => shown.has(talc.id) && !talc.on)
    ? board.talcs.map((talc) => (shown.has(talc.id) && !talc.on ? { ...talc, on: true } : talc))
    : board.talcs;
  return {
    board: { ...board, talcs: boardTalcs, items: [...board.items, ...added] },
    ids: added.map((item) => item.id),
  };
}

/** Copies several items in place on the board, set a little to one side. */
export function duplicateItems(
  board: Board,
  ids: readonly string[],
  options: PasteOptions = {},
): { board: Board; ids: string[] } {
  const wanted = new Set(ids);
  return pasteItems(
    board,
    board.items.filter((item) => wanted.has(item.id)),
    options,
  );
}

/** Where {@link reorderItems} sends items. */
export type StackMove = 'front' | 'forward' | 'backward' | 'back';

/**
 * Changes where items sit in the stacking order. Later items are drawn over earlier ones of the
 * same kind on the same talc. `forward` and `backward` move one place past the nearest item that
 * is not being moved; `front` and `back` go all the way.
 */
export function reorderItems(board: Board, ids: readonly string[], to: StackMove): Board {
  const wanted = new Set(ids);
  const items = [...board.items];
  if (!items.some((item) => wanted.has(item.id))) return board;
  let next: Item[];
  if (to === 'front' || to === 'back') {
    const moving = items.filter((item) => wanted.has(item.id));
    const rest = items.filter((item) => !wanted.has(item.id));
    next = to === 'front' ? [...rest, ...moving] : [...moving, ...rest];
  } else {
    next = items;
    const step = to === 'forward' ? 1 : -1;
    // Walk from the end the items are moving towards, so they keep their order among themselves.
    for (let i = to === 'forward' ? next.length - 2 : 1; i >= 0 && i < next.length; i -= step) {
      const j = i + step;
      const a = next[i]!;
      const b = next[j];
      if (b && wanted.has(a.id) && !wanted.has(b.id)) {
        next[i] = b;
        next[j] = a;
      }
    }
  }
  return next.every((item, i) => item === board.items[i]) ? board : { ...board, items: next };
}

/**
 * Puts other items in an item's place in the stacking order (for a stroke the eraser has cut in
 * two). With no replacements the item is deleted.
 */
export function replaceItem(board: Board, id: string, replacements: readonly Item[]): Board {
  if (!findItem(board, id)) return board;
  return {
    ...board,
    items: board.items.flatMap((item) => (item.id === id ? [...replacements] : [item])),
  };
}

// Available in both supported runtimes without importing DOM types into core.
declare function structuredClone<T>(value: T): T;
