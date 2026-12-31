// Every edit the app makes to a board, as pure functions. Each takes a board and returns a new
// one; the board passed in is never changed, and anything an edit does not touch is shared with
// the old board, so `===` tells you cheaply what changed. When an edit has nothing to do (an id
// that does not exist, a value that is already set) the same board comes back.
//
// Objects are always copied with spread and never rebuilt field by field, so fields this version
// does not know survive every edit.
//
// These functions do not touch `modified`: call `touch` when you save.

import { offsetLonLat } from '../geo/local.js';
import { mercatorProject, mercatorUnproject } from '../geo/mercator.js';
import type { LonLat } from '../geo/types.js';
import type { Affiliation } from '../symbols/descriptor.js';
import { isoTime } from './create.js';
import { graphicType } from './graphics.js';
import { newId } from './ids.js';
import type {
  Board,
  GraphicItem,
  GraphicStyle,
  InkItem,
  Item,
  LabelItem,
  Phase,
  Talc,
  UnitItem,
} from './types.js';
import { isGraphic, isInk, isKnownItem, isLabel, isSpanItem, isUnit } from './types.js';

// ---------- small helpers ----------

/** Removes keys whose value is undefined, so a patch can clear an optional field. */
function compact<T extends object>(obj: T): T {
  const out = { ...obj } as Record<string, unknown>;
  for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
  return out as T;
}

function mapItem(board: Board, id: string, fn: (item: Item) => Item): Board {
  let changed = false;
  const items = board.items.map((item) => {
    if (item.id !== id) return item;
    const next = fn(item);
    if (next !== item) changed = true;
    return next;
  });
  return changed ? { ...board, items } : board;
}

function move<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  const [moved] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, moved as T);
  return out;
}

// ---------- lookups ----------

/** The item with the given id, or undefined. */
export function findItem(board: Board, id: string): Item | undefined {
  return board.items.find((item) => item.id === id);
}

/** The talc with the given id, or undefined. */
export function findTalc(board: Board, id: string): Talc | undefined {
  return board.talcs.find((talc) => talc.id === id);
}

/** The phase with the given id, or undefined. */
export function findPhase(board: Board, id: string): Phase | undefined {
  return board.phases.find((phase) => phase.id === id);
}

/** Where a phase comes in the order of play, counting from 0, or -1 when there is no such phase. */
export function phaseIndex(board: Board, phaseId: string): number {
  return board.phases.findIndex((phase) => phase.id === phaseId);
}

// ---------- positions and visibility ----------

/**
 * Where a unit is in a phase: its entry for that phase, or failing that the latest entry from an
 * earlier phase. Null when the unit is off the board (it has left, or has not arrived yet) or the
 * phase does not exist.
 */
export function positionAt(board: Board, unit: UnitItem, phaseId: string): LonLat | null {
  for (let i = phaseIndex(board, phaseId); i >= 0; i--) {
    const entry = unit.pos[board.phases[i]!.id];
    if (entry !== undefined) return entry;
  }
  return null;
}

/** Slow start, slow finish: the easing used for phase playback. */
export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Where to draw a unit part-way through a phase change, and how solid. */
export interface TweenedPosition {
  /** Position to draw at. */
  at: LonLat;
  /** Opacity from 0 to 1: units arriving fade in and units leaving fade out. */
  opacity: number;
}

/**
 * Where a unit is part-way between two phases, for animated playback. `t` runs from 0 (at
 * `fromPhase`) to 1 (at `toPhase`) and is eased. A unit on the board in both phases slides in a
 * straight line on the map (straight in Web Mercator); one that arrives fades in where it will
 * stand, one that leaves fades out where it stood. Null when it is on the board in neither.
 */
export function interpolatedPosition(
  board: Board,
  unit: UnitItem,
  fromPhase: string,
  toPhase: string,
  t: number,
  ease: (t: number) => number = easeInOut,
): TweenedPosition | null {
  const a = positionAt(board, unit, fromPhase);
  const b = positionAt(board, unit, toPhase);
  const k = ease(Math.max(0, Math.min(1, t)));
  if (a && b) {
    const pa = mercatorProject(a);
    const pb = mercatorProject(b);
    const at = mercatorUnproject([pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k]);
    return { at, opacity: 1 };
  }
  if (b) return { at: [b[0], b[1]], opacity: k };
  if (a) return { at: [a[0], a[1]], opacity: 1 - k };
  return null;
}

/**
 * The move a unit makes into a phase: where it stood in the phase before and where it stands
 * now. Null in the first phase, or when it is off the board in either phase. Used for movement
 * trails.
 */
export function unitMove(
  board: Board,
  unit: UnitItem,
  phaseId: string,
): { from: LonLat; to: LonLat } | null {
  const i = phaseIndex(board, phaseId);
  if (i < 1) return null;
  const from = positionAt(board, unit, board.phases[i - 1]!.id);
  const to = positionAt(board, unit, phaseId);
  return from && to ? { from, to } : null;
}

/** Options for {@link isItemVisible} and {@link visibleItems}. */
export interface VisibilityOptions {
  /** Count items on hidden talcs as visible too (exports sometimes want everything). */
  ignoreTalcs?: boolean;
}

/**
 * True when an item shows in a phase: its talc is on, and it is a unit that is on the board, or a
 * graphic, ink stroke or label whose `from`..`until` span includes the phase. Items of unknown
 * kinds are never visible.
 */
export function isItemVisible(
  board: Board,
  item: Item,
  phaseId: string,
  options: VisibilityOptions = {},
): boolean {
  if (!isKnownItem(item)) return false;
  if (!options.ignoreTalcs && !findTalc(board, item.talc)?.on) return false;
  if (isUnit(item)) return positionAt(board, item, phaseId) !== null;
  const i = phaseIndex(board, phaseId);
  if (i < 0) return false;
  const from = item.from === undefined ? -1 : phaseIndex(board, item.from);
  const until = item.until === undefined ? -1 : phaseIndex(board, item.until);
  return (from < 0 || i >= from) && (until < 0 || i <= until);
}

/** The items that show in a phase, in board order. */
export function visibleItems(
  board: Board,
  phaseId: string,
  options: VisibilityOptions = {},
): Item[] {
  return board.items.filter((item) => isItemVisible(board, item, phaseId, options));
}

// ---------- board details ----------

/** The board-level fields {@link updateBoard} may change. */
export type BoardDetails = Partial<
  Pick<Board, 'title' | 'sub' | 'basemap' | 'view' | 'marking' | 'hHour' | 'orbat' | 'sync' | 'ext'>
>;

/** Changes board-level details. Pass `undefined` for an optional field to clear it. */
export function updateBoard(board: Board, patch: BoardDetails): Board {
  return compact({ ...board, ...patch });
}

/** Stamps the board as changed now. Call when saving. */
export function touch(board: Board, now?: Date | string): Board {
  return { ...board, modified: isoTime(now) };
}

/** Stores one feature's data under `ext`, leaving other features' data alone. */
export function setExt(board: Board, feature: string, data: unknown): Board {
  const ext = { ...board.ext };
  if (data === undefined) delete ext[feature];
  else ext[feature] = data;
  return { ...board, ext };
}

// ---------- talcs ----------

/** Options for {@link addTalc}. */
export interface NewTalc {
  /** Talc id. Random when absent. */
  id?: string;
  /** Talc name. `Talc N` when absent. */
  name?: string;
}

/** Adds a talc on top of the others and makes it the active one. */
export function addTalc(board: Board, talc: NewTalc = {}): Board {
  const id = talc.id ?? newId('t');
  if (findTalc(board, id)) return board;
  const name = talc.name ?? `Talc ${board.talcs.length + 1}`;
  return { ...board, talcs: [...board.talcs, { id, name, on: true }], active: id };
}

/** Changes a talc's name, visibility, lock or opacity. */
export function updateTalc(board: Board, id: string, patch: Partial<Omit<Talc, 'id'>>): Board {
  if (!findTalc(board, id)) return board;
  return {
    ...board,
    talcs: board.talcs.map((talc) => (talc.id === id ? compact({ ...talc, ...patch }) : talc)),
  };
}

/** Renames a talc. */
export function renameTalc(board: Board, id: string, name: string): Board {
  return updateTalc(board, id, { name });
}

/** Shows or hides a talc. With no `on`, flips it. */
export function toggleTalc(board: Board, id: string, on?: boolean): Board {
  const talc = findTalc(board, id);
  if (!talc) return board;
  const next = on ?? !talc.on;
  return next === talc.on ? board : updateTalc(board, id, { on: next });
}

/** Shows only one talc and hides the rest. */
export function soloTalc(board: Board, id: string): Board {
  if (!findTalc(board, id)) return board;
  return { ...board, talcs: board.talcs.map((talc) => ({ ...talc, on: talc.id === id })) };
}

/** Shows every talc. */
export function showAllTalcs(board: Board): Board {
  if (board.talcs.every((talc) => talc.on)) return board;
  return { ...board, talcs: board.talcs.map((talc) => (talc.on ? talc : { ...talc, on: true })) };
}

/** Moves a talc to a new place in the stack (0 is the bottom). */
export function reorderTalc(board: Board, id: string, toIndex: number): Board {
  const from = board.talcs.findIndex((talc) => talc.id === id);
  if (from < 0 || from === toIndex) return board;
  return { ...board, talcs: move(board.talcs, from, toIndex) };
}

/** Makes a talc the one new marks go on. */
export function setActiveTalc(board: Board, id: string): Board {
  return findTalc(board, id) && board.active !== id ? { ...board, active: id } : board;
}

/**
 * Deletes a talc and everything on it. The last talc cannot be deleted. If it was the active
 * talc, the first remaining talc becomes active.
 */
export function deleteTalc(board: Board, id: string): Board {
  if (!findTalc(board, id) || board.talcs.length < 2) return board;
  const talcs = board.talcs.filter((talc) => talc.id !== id);
  return {
    ...board,
    talcs,
    items: board.items.filter((item) => item.talc !== id),
    active: board.active === id ? talcs[0]!.id : board.active,
  };
}

/**
 * The talc a unit of the given side belongs on, going by talc names: enemy symbols on a talc
 * called something like "Enemy", friendly ones on "Own forces". Null when no talc matches.
 */
export function talcForAffiliation(board: Board, affiliation: Affiliation): string | null {
  const patterns: Partial<Record<Affiliation, RegExp>> = {
    H: /enemy|hostile|red|opfor|threat/i,
    F: /own|friend|blue/i,
  };
  const re = patterns[affiliation];
  return (re && board.talcs.find((talc) => re.test(talc.name))?.id) ?? null;
}

/**
 * The talc a new control measure or chinagraph stroke should go on. Normally the active talc; but
 * when the active talc holds forces, graphics go to a talc named like "Control measures" and ink
 * to one named like "Chinagraph", if the board has one.
 */
export function talcForMark(board: Board, kind: 'graphic' | 'ink'): string {
  const current = findTalc(board, board.active);
  if (!current || !/own|friend|enemy|hostile|opfor/i.test(current.name)) return board.active;
  const re = kind === 'ink' ? /chinagraph|note|ink/i : /control|measure|graphic/i;
  return (board.talcs.find((talc) => re.test(talc.name)) ?? current).id;
}

// ---------- phases ----------

/** Options for {@link addPhase}. */
export interface NewPhase {
  /** Phase id. Random when absent. */
  id?: string;
  /** Phase name. `Phase N` (its place in the order) when absent. */
  name?: string;
  /** What happens in it. */
  note?: string;
  /** Start time in minutes relative to H-hour. */
  offsetMin?: number;
  /** Id of the phase to insert after. At the end when absent or unknown. */
  after?: string;
}

/**
 * Adds a phase. Nothing else needs to change: items refer to phases by id, and units simply stay
 * where they were until they are moved in the new phase.
 */
export function addPhase(board: Board, phase: NewPhase = {}): Board {
  const id = phase.id ?? newId('p');
  if (findPhase(board, id)) return board;
  const afterIndex = phase.after === undefined ? -1 : phaseIndex(board, phase.after);
  const index = afterIndex < 0 ? board.phases.length : afterIndex + 1;
  const created: Phase = compact({
    id,
    name: phase.name ?? `Phase ${index}`,
    note: phase.note ?? '',
    offsetMin: phase.offsetMin,
  });
  const phases = [...board.phases];
  phases.splice(index, 0, created);
  return { ...board, phases };
}

/** Changes a phase's name, note or time. Pass `offsetMin: undefined` to clear the time. */
export function updatePhase(board: Board, id: string, patch: Partial<Omit<Phase, 'id'>>): Board {
  if (!findPhase(board, id)) return board;
  return {
    ...board,
    phases: board.phases.map((phase) =>
      phase.id === id ? compact({ ...phase, ...patch }) : phase,
    ),
  };
}

/** Renames a phase. */
export function renamePhase(board: Board, id: string, name: string): Board {
  return updatePhase(board, id, { name });
}

/**
 * Moves a phase to a new place in the order of play. A phase takes its moves with it: each
 * unit's entry for the phase stays tied to that phase, so units re-sequence their moves in the
 * new order and never jump back and forth. If a graphic's `from` phase ends up after its `until`
 * phase, the two are swapped so it still shows.
 */
export function reorderPhase(board: Board, id: string, toIndex: number): Board {
  const from = phaseIndex(board, id);
  if (from < 0 || from === toIndex) return board;
  const phases = move(board.phases, from, toIndex);
  const order = new Map(phases.map((phase, i) => [phase.id, i]));
  const items = board.items.map((item) => {
    if (!isSpanItem(item) || item.from === undefined || item.until === undefined) return item;
    const a = order.get(item.from);
    const b = order.get(item.until);
    return a !== undefined && b !== undefined && a > b
      ? { ...item, from: item.until, until: item.from }
      : item;
  });
  return { ...board, phases, items };
}

/**
 * Deletes a phase without changing what any other phase looks like. The last phase cannot be
 * deleted.
 *
 * - A unit's move in the deleted phase is carried into the next phase, unless the unit already
 *   has a move there. So a unit still ends up where it was going, one phase later.
 * - A graphic, ink stroke or label that started in the deleted phase now starts in the next one;
 *   one that ended there now ends in the phase before.
 * - Anything that only ever showed in the deleted phase is deleted with it.
 */
export function deletePhase(board: Board, id: string): Board {
  const index = phaseIndex(board, id);
  if (index < 0 || board.phases.length < 2) return board;
  const next = board.phases[index + 1]?.id;
  const previous = board.phases[index - 1]?.id;
  const phases = board.phases.filter((phase) => phase.id !== id);
  const items: Item[] = [];
  for (const item of board.items) {
    if (isUnit(item)) {
      if (!(id in item.pos)) {
        items.push(item);
        continue;
      }
      const { [id]: entry, ...pos } = item.pos;
      if (next !== undefined && pos[next] === undefined && entry !== undefined) pos[next] = entry;
      // A unit that was only on the board in the deleted phase goes with it.
      if (Object.values(pos).some((p) => p !== null)) items.push({ ...item, pos });
    } else if (isSpanItem(item) && (item.from === id || item.until === id)) {
      // Started here with nothing after, or ended here with nothing before: it only showed here.
      if (
        (item.from === id && next === undefined) ||
        (item.until === id && previous === undefined)
      ) {
        continue;
      }
      const patched = { ...item };
      if (item.from === id) patched.from = next;
      if (item.until === id) patched.until = previous;
      // If the span has turned inside out, it only showed in the deleted phase.
      const a = phases.findIndex((phase) => phase.id === patched.from);
      const b = phases.findIndex((phase) => phase.id === patched.until);
      if (a >= 0 && b >= 0 && a > b) continue;
      items.push(patched);
    } else {
      items.push(item);
    }
  }
  return { ...board, phases, items };
}

// ---------- items: adding ----------

function withItem(board: Board, item: Item): Board {
  if (findItem(board, item.id)) return board;
  const talcId = item.talc;
  const talcs = board.talcs.map((talc) =>
    talc.id === talcId && !talc.on ? { ...talc, on: true } : talc,
  );
  const changedTalcs = talcs.some((talc, i) => talc !== board.talcs[i]);
  return { ...board, talcs: changedTalcs ? talcs : board.talcs, items: [...board.items, item] };
}

/**
 * Adds any ready-made item to the top of the board and shows its talc. Use the typed helpers
 * ({@link addUnit}, {@link addGraphic}, {@link addInk}, {@link addLabel}) where you can; this is
 * for feature modules adding kinds of their own. Does nothing if the id is already taken.
 */
export function addItem(board: Board, item: Item): Board {
  return withItem(board, item);
}

/** What {@link addUnit} needs. */
export interface NewUnit {
  /** Symbol identification code. */
  sidc: string;
  /** Where to put it. */
  at: LonLat;
  /** Id of the phase it arrives in. The first phase when absent. */
  phase?: string;
  /** Talc id. The active talc when absent. */
  talc?: string;
  /** Item id. Random when absent: pass one if you need to select the new unit. */
  id?: string;
  /** Its own name. */
  designation?: string;
  /** The formation it belongs to. */
  higher?: string;
  /** Notes. */
  note?: string;
  /** Other text amplifiers. */
  mods?: Record<string, unknown>;
  /** ORBAT node id. */
  orbat?: string;
}

/** Places a unit. It is on the board from the given phase onward. Its talc is shown. */
export function addUnit(board: Board, unit: NewUnit): Board {
  const phase = unit.phase ?? board.phases[0]!.id;
  const item: UnitItem = compact({
    id: unit.id ?? newId(),
    kind: 'unit' as const,
    talc: unit.talc ?? board.active,
    sidc: unit.sidc,
    designation: unit.designation ?? '',
    higher: unit.higher ?? '',
    note: unit.note ?? '',
    mods: unit.mods,
    orbat: unit.orbat,
    pos: { [phase]: unit.at },
  });
  return withItem(board, item);
}

/** What {@link addGraphic} needs. */
export interface NewGraphic {
  /** Graphic type key, for example `phase-line`. */
  type: string;
  /** Control points. */
  pts: LonLat[];
  /** Name without prefix. The next unused name for the type when absent. */
  name?: string;
  /** Id of the first phase it shows in. */
  from?: string;
  /** Id of the last phase it shows in. */
  until?: string;
  /** Talc id. The active talc when absent. */
  talc?: string;
  /** Item id. Random when absent. */
  id?: string;
  /** Drawing overrides. */
  style?: GraphicStyle;
  /** Anything else the type needs. */
  props?: Record<string, unknown>;
}

/** Adds a control measure or other graphic. Its talc is shown. */
export function addGraphic(board: Board, graphic: NewGraphic): Board {
  const item: GraphicItem = compact({
    id: graphic.id ?? newId(),
    kind: 'graphic' as const,
    talc: graphic.talc ?? board.active,
    type: graphic.type,
    name: graphic.name ?? nextGraphicName(board, graphic.type),
    pts: graphic.pts,
    from: graphic.from,
    until: graphic.until,
    style: graphic.style,
    props: graphic.props,
  });
  return withItem(board, item);
}

/** What {@link addInk} needs. */
export interface NewInk {
  /** The stroke. */
  pts: LonLat[];
  /** Pen pressure per point, 0 to 1. */
  pressure?: number[];
  /** Stroke colour. */
  colour?: string;
  /** Stroke width in screen pixels. */
  width?: number;
  /** Id of the first phase it shows in. */
  from?: string;
  /** Id of the last phase it shows in. */
  until?: string;
  /** Talc id. The active talc when absent. */
  talc?: string;
  /** Item id. Random when absent. */
  id?: string;
}

/** Adds a freehand chinagraph stroke. Its talc is shown. */
export function addInk(board: Board, ink: NewInk): Board {
  const item: InkItem = compact({
    id: ink.id ?? newId(),
    kind: 'ink' as const,
    talc: ink.talc ?? board.active,
    pts: ink.pts,
    pressure: ink.pressure,
    colour: ink.colour,
    width: ink.width,
    from: ink.from,
    until: ink.until,
  });
  return withItem(board, item);
}

/** What {@link addLabel} needs. */
export interface NewLabel {
  /** The words. */
  text: string;
  /** Where to anchor them. */
  at: LonLat;
  /** Text size in screen pixels. */
  size?: number;
  /** Text colour. */
  colour?: string;
  /** Rotation in degrees clockwise. */
  rot?: number;
  /** Id of the first phase it shows in. */
  from?: string;
  /** Id of the last phase it shows in. */
  until?: string;
  /** Talc id. The active talc when absent. */
  talc?: string;
  /** Item id. Random when absent. */
  id?: string;
}

/** Adds a text label. Its talc is shown. */
export function addLabel(board: Board, label: NewLabel): Board {
  const item: LabelItem = compact({
    id: label.id ?? newId(),
    kind: 'label' as const,
    talc: label.talc ?? board.active,
    text: label.text,
    at: label.at,
    size: label.size,
    colour: label.colour,
    rot: label.rot,
    from: label.from,
    until: label.until,
  });
  return withItem(board, item);
}

/**
 * The next unused name for a new graphic of a type: `RED`, then `BLUE`... for phase lines,
 * `FALCON`, `HAWK`... for objectives. Names already used by any graphic on the board are skipped.
 * When the list runs out, or the type has no list, the answer is a number.
 */
export function nextGraphicName(board: Board, type: string): string {
  const graphics = board.items.filter(isGraphic);
  const used = new Set(graphics.map((g) => g.name));
  const free = graphicType(type)?.names?.find((name) => !used.has(name));
  if (free) return free;
  let n = graphics.filter((g) => g.type === type).length + 1;
  while (used.has(String(n))) n++;
  return String(n);
}

// ---------- items: changing ----------

/**
 * Changes fields of any item by id, whatever its kind. `id` and `kind` cannot be changed. Pass
 * `undefined` to clear an optional field. If the talc changes, the new talc is shown. Prefer the
 * typed helpers below; this one is for feature modules and unknown fields.
 */
export function updateItem(board: Board, id: string, patch: Record<string, unknown>): Board {
  const current = findItem(board, id);
  if (!current) return board;
  const next = mapItem(board, id, (item) =>
    compact({ ...item, ...patch, id: item.id, kind: item.kind }),
  );
  const talc = patch['talc'];
  return typeof talc === 'string' && talc !== current.talc ? toggleTalc(next, talc, true) : next;
}

/** Changes a unit's code, names, notes, amplifiers, talc or positions. */
export function updateUnit(
  board: Board,
  id: string,
  patch: Partial<Omit<UnitItem, 'id' | 'kind'>>,
): Board {
  const item = findItem(board, id);
  return item && isUnit(item) ? updateItem(board, id, patch) : board;
}

/** Changes a graphic's type, name, points, span, style, props or talc. */
export function updateGraphic(
  board: Board,
  id: string,
  patch: Partial<Omit<GraphicItem, 'id' | 'kind'>>,
): Board {
  const item = findItem(board, id);
  return item && isGraphic(item) ? updateItem(board, id, patch) : board;
}

/** Changes an ink stroke's colour, width, points, span or talc. */
export function updateInk(
  board: Board,
  id: string,
  patch: Partial<Omit<InkItem, 'id' | 'kind'>>,
): Board {
  const item = findItem(board, id);
  return item && isInk(item) ? updateItem(board, id, patch) : board;
}

/** Changes a label's text, position, look, span or talc. */
export function updateLabel(
  board: Board,
  id: string,
  patch: Partial<Omit<LabelItem, 'id' | 'kind'>>,
): Board {
  const item = findItem(board, id);
  return item && isLabel(item) ? updateItem(board, id, patch) : board;
}

/** Puts a unit at a position in a phase. It stays there in later phases until it moves again. */
export function moveUnit(board: Board, id: string, phaseId: string, at: LonLat): Board {
  if (phaseIndex(board, phaseId) < 0) return board;
  return mapItem(board, id, (item) =>
    isUnit(item) ? { ...item, pos: { ...item.pos, [phaseId]: at } } : item,
  );
}

/** Takes a unit off the board from a phase onward (until it is brought back). */
export function unitLeaves(board: Board, id: string, phaseId: string): Board {
  if (phaseIndex(board, phaseId) < 0) return board;
  return mapItem(board, id, (item) =>
    isUnit(item) ? { ...item, pos: { ...item.pos, [phaseId]: null } } : item,
  );
}

/**
 * Brings a unit back onto the board in a phase, at the last place it stood in any earlier phase.
 * If it has never stood anywhere before that phase, `fallback` is used (the middle of the view,
 * say).
 */
export function unitReturns(board: Board, id: string, phaseId: string, fallback: LonLat): Board {
  const index = phaseIndex(board, phaseId);
  if (index < 0) return board;
  return mapItem(board, id, (item) => {
    if (!isUnit(item)) return item;
    let last: LonLat | undefined;
    for (let i = index - 1; i >= 0 && !last; i--) last = item.pos[board.phases[i]!.id] ?? undefined;
    return { ...item, pos: { ...item.pos, [phaseId]: last ?? fallback } };
  });
}

/**
 * Removes a unit's entry for a phase, so it goes back to inheriting from the phase before
 * ("undo this phase's move"). Does nothing when that is the unit's only entry.
 */
export function clearUnitMove(board: Board, id: string, phaseId: string): Board {
  return mapItem(board, id, (item) => {
    if (!isUnit(item) || !(phaseId in item.pos) || Object.keys(item.pos).length < 2) return item;
    const { [phaseId]: _removed, ...pos } = item.pos;
    return { ...item, pos };
  });
}

/** Replaces the points of a graphic or an ink stroke. */
export function setItemPoints(board: Board, id: string, pts: LonLat[]): Board {
  return mapItem(board, id, (item) => (isGraphic(item) || isInk(item) ? { ...item, pts } : item));
}

/** Moves one control point of a graphic. */
export function moveVertex(board: Board, id: string, index: number, at: LonLat): Board {
  return mapItem(board, id, (item) => {
    if (!isGraphic(item) || index < 0 || index >= item.pts.length) return item;
    return { ...item, pts: item.pts.map((p, i) => (i === index ? at : p)) };
  });
}

/**
 * Shifts an item by a number of degrees of longitude and latitude, as when it is dragged.
 * A graphic, ink stroke or label moves whole. A unit moves in the given phase only (required for
 * units), starting from wherever it stands in that phase; a unit that is off the board does not
 * move.
 */
export function translateItem(
  board: Board,
  id: string,
  dLon: number,
  dLat: number,
  phaseId?: string,
): Board {
  const shift = (p: Readonly<LonLat>): LonLat => [p[0] + dLon, p[1] + dLat];
  return mapItem(board, id, (item) => {
    if (isUnit(item)) {
      const here = phaseId === undefined ? null : positionAt(board, item, phaseId);
      if (!here || phaseId === undefined) return item;
      return { ...item, pos: { ...item.pos, [phaseId]: shift(here) } };
    }
    if (isGraphic(item) || isInk(item)) return { ...item, pts: item.pts.map(shift) };
    if (isLabel(item)) return { ...item, at: shift(item.at) };
    return item;
  });
}

/** Options for {@link duplicateItem}. */
export interface DuplicateOptions {
  /** Id for the copy. Random when absent. */
  id?: string;
  /** How far east of the original to put the copy, in metres. Defaults to 260. */
  east?: number;
  /** How far north of the original to put the copy, in metres. Defaults to -160 (south). */
  north?: number;
}

/** Copies an item, set a little to one side so the two do not sit on top of each other. */
export function duplicateItem(board: Board, id: string, options: DuplicateOptions = {}): Board {
  const item = findItem(board, id);
  if (!item || !isKnownItem(item)) return board;
  const east = options.east ?? 260;
  const north = options.north ?? -160;
  const shift = (p: Readonly<LonLat>): LonLat => offsetLonLat(p, east, north);
  const copyId = options.id ?? newId();
  let copy: Item;
  if (isUnit(item)) {
    const pos: UnitItem['pos'] = {};
    for (const [phase, p] of Object.entries(item.pos)) pos[phase] = p ? shift(p) : null;
    copy = { ...item, id: copyId, pos };
  } else if (isLabel(item)) {
    copy = { ...item, id: copyId, at: shift(item.at) };
  } else {
    copy = { ...item, id: copyId, pts: item.pts.map(shift) };
  }
  return withItem(board, copy);
}

// ---------- items: deleting ----------

/** Deletes one item. */
export function deleteItem(board: Board, id: string): Board {
  return deleteItems(board, [id]);
}

/** Deletes several items. */
export function deleteItems(board: Board, ids: readonly string[]): Board {
  const gone = new Set(ids);
  const items = board.items.filter((item) => !gone.has(item.id));
  return items.length === board.items.length ? board : { ...board, items };
}
