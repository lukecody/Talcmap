// The select tool: click to select, shift-click or drag a box with Shift to select several, drag
// to move, drag the dots to reshape. Also the editing commands that act on the selection (delete,
// duplicate, copy and paste, order, lock, undo, redo) and the keyboard on the map: Tab steps
// through the marks and the arrow keys nudge them.

import { signal } from '@preact/signals';
import type { Board, Item, LonLat, Point } from '@talcmap/core';
import {
  deleteItems,
  duplicateItems,
  findItem,
  findTalc,
  isGraphic,
  isInk,
  isItemVisible,
  isLabel,
  isLocked,
  isUnit,
  moveUnit,
  pasteItems,
  positionAt,
  reorderItems,
  replaceItem,
  roundLonLat,
  setItemPoints,
  setLocked,
  translateItems,
  updateItem,
} from '@talcmap/core';
import { registerCommand, runCommand } from '../../app/commands.js';
import { hitAt, projection } from '../../map/view.js';
import { itemKind } from '../../overlay/index.js';
import {
  board,
  cancelPreview,
  commitPreview,
  edit,
  preview,
  redoEdit,
  undoEdit,
} from '../../state/board.js';
import { canEdit, hover, phaseId, pin, select, selection } from '../../state/ui.js';
import { registerTool } from '../../tools/registry.js';
import { toast } from '../../ui/toast.js';
import { snapMark, snapMarkup, snapped } from '../graphics/snap.js';
import { fitMarks } from './fit.js';
import './bar.js';

type Drag =
  | { kind: 'move'; ids: string[]; start: LonLat; from: Point; moved: boolean }
  | {
      kind: 'vertex';
      id: string;
      index: number;
      part: 'vertex' | 'midpoint';
      from: Point;
      moved: boolean;
    }
  | { kind: 'box'; from: Point; keep: string[] }
  | { kind: 'none' };

let drag: Drag | null = null;

/** The box being dragged out to select several marks, in board pixels. */
const box = signal<{ a: Point; b: Point } | null>(null);

/**
 * True while a mark has the keyboard: it was reached with Tab, so the arrow keys move it. A press
 * on the map hands the arrow keys back to the phases.
 */
export const keyboardOnMark = signal(false);

/** True when an item may be changed on the map: neither it nor its talc is locked. */
export function editable(item: Item): boolean {
  if (isLocked(item)) return false;
  return !findTalc(board.value, typeof item.talc === 'string' ? item.talc : '')?.locked;
}

/** Rounds an item's coordinates to what the format stores, after arithmetic on them. */
function tidy(b: Board, id: string, phase: string): Board {
  const item = findItem(b, id);
  if (!item) return b;
  if (isUnit(item)) {
    const at = positionAt(b, item, phase);
    return at ? moveUnit(b, id, phase, roundLonLat(at)) : b;
  }
  if (isGraphic(item) || isInk(item))
    return setItemPoints(
      b,
      id,
      item.pts.map((p) => roundLonLat(p)),
    );
  if (isLabel(item)) return updateItem(b, id, { at: roundLonLat(item.at) });
  return b;
}

/** Moves marks by an amount, rounding what they end up with. */
function moved(b: Board, ids: readonly string[], dLon: number, dLat: number): Board {
  const phase = phaseId.value;
  let next = translateItems(b, ids, dLon, dLat, phase);
  for (const id of ids) next = tidy(next, id, phase);
  return next;
}

const selectedEditable = (): string[] =>
  selection.value.filter((id) => {
    const item = findItem(board.value, id);
    return !!item && editable(item);
  });

function setSelection(ids: readonly string[]): void {
  selection.value = [...ids];
  if (ids.length) pin.value = null;
}

/** The positions that stand for an item when a box is dragged over the map. */
function marks(item: Item): LonLat[] {
  if (isUnit(item)) {
    const at = positionAt(board.value, item, phaseId.value);
    return at ? [at] : [];
  }
  if (isGraphic(item) || isInk(item)) return item.pts;
  if (isLabel(item)) return [item.at];
  return [];
}

/** The marks showing now, in board order. */
function showing(): Item[] {
  const b = board.value;
  return b.items.filter((item) => isItemVisible(b, item, phaseId.value));
}

function inBox(a: Point, b: Point): string[] {
  const p = projection.peek();
  if (!p) return [];
  const [x0, x1] = a[0] < b[0] ? [a[0], b[0]] : [b[0], a[0]];
  const [y0, y1] = a[1] < b[1] ? [a[1], b[1]] : [b[1], a[1]];
  return showing()
    .filter((item) => {
      const pts = marks(item).map((q) => p.project(q));
      // A mark is chosen when most of it is inside the box, so a long line passing through is not.
      const inside = pts.filter((q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1);
      return pts.length > 0 && inside.length * 2 > pts.length;
    })
    .map((item) => item.id);
}

function surfaceFocused(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.activeElement instanceof HTMLElement &&
    document.activeElement.classList.contains('t-surface')
  );
}

registerTool({
  id: 'select',
  label: 'Select and move',
  icon: 'cursor',
  shortcut: 'V',
  order: 10,
  cursor: 'grab',
  onDown(pointer) {
    keyboardOnMark.value = false;
    const hit = hitAt(pointer.point, {
      tolerance: pointer.tolerance,
      handles: selection.value.length === 1,
      filter: editable,
    });
    if (pointer.shiftKey) {
      // Shift adds to the selection: one mark at a time, or everything in a box.
      const any =
        hit?.part === 'body' ? hit : hitAt(pointer.point, { tolerance: pointer.tolerance });
      if (any) {
        const has = selection.value.includes(any.id);
        setSelection(
          has ? selection.value.filter((id) => id !== any.id) : [...selection.value, any.id],
        );
        drag = { kind: 'none' };
      } else drag = { kind: 'box', from: pointer.point, keep: [...selection.value] };
      return 'capture';
    }
    if (!hit) {
      // Locked marks can still be selected to read about them; they just do not move.
      const any = hitAt(pointer.point, { tolerance: pointer.tolerance });
      select(any ? any.id : null);
      if (!any) pin.value = null;
      return 'pan';
    }
    if (hit.part === 'body') {
      // Dragging one of several selected marks moves them all.
      const group = selection.value.length > 1 && selection.value.includes(hit.id);
      if (!group) select(hit.id);
      drag = {
        kind: 'move',
        ids: group ? selectedEditable() : [hit.id],
        start: pointer.lonLat,
        from: pointer.point,
        moved: false,
      };
    } else {
      drag = {
        kind: 'vertex',
        id: hit.id,
        index: hit.index,
        part: hit.part,
        from: pointer.point,
        moved: false,
      };
    }
    return 'capture';
  },
  onDrag(pointer) {
    const d = drag;
    if (!d || d.kind === 'none') return;
    if (d.kind === 'box') {
      box.value = { a: d.from, b: pointer.point };
      return;
    }
    if (!d.moved) {
      const far = Math.hypot(pointer.point[0] - d.from[0], pointer.point[1] - d.from[1]);
      if (far < (pointer.pointerType === 'mouse' ? 3 : 6)) return;
      d.moved = true;
    }
    if (d.kind === 'move') {
      const dLon = pointer.lonLat[0] - d.start[0];
      const dLat = pointer.lonLat[1] - d.start[1];
      preview((b) => moved(b, d.ids, dLon, dLat));
      return;
    }
    const to = snapped(pointer, new Set([d.id])).lonLat;
    const move = { index: d.index, kind: d.part, to, projection: pointer.projection };
    preview((b) => {
      const item = findItem(b, d.id);
      const kind = item ? itemKind(item.kind) : undefined;
      if (!item || !kind?.reshape) return b;
      return replaceItem(b, d.id, [kind.reshape(item, move)]);
    });
  },
  onUp() {
    const d = drag;
    drag = null;
    snapMark.value = null;
    if (d?.kind === 'box') {
      const area = box.value;
      box.value = null;
      if (area && Math.hypot(area.b[0] - area.a[0], area.b[1] - area.a[1]) > 4) {
        setSelection([...new Set([...d.keep, ...inBox(area.a, area.b)])]);
      }
      return;
    }
    if (d && d.kind !== 'none' && d.moved) commitPreview();
    else cancelPreview();
  },
  onCancel() {
    drag = null;
    box.value = null;
    snapMark.value = null;
    cancelPreview();
  },
  onDeactivate() {
    drag = null;
    box.value = null;
    snapMark.value = null;
    keyboardOnMark.value = false;
    cancelPreview();
    hover.value = null;
  },
  onHover(pointer) {
    const hit = hitAt(pointer.point, { tolerance: pointer.tolerance });
    const next = hit ? { id: hit.id, x: pointer.point[0], y: pointer.point[1] } : null;
    if (next || hover.value) hover.value = next;
  },
  onDoubleClick(pointer) {
    const hit = hitAt(pointer.point, {
      tolerance: pointer.tolerance,
      handles: selection.value.length === 1,
      filter: editable,
    });
    if (!hit) return;
    const item = findItem(board.value, hit.id);
    if (!item) return;
    if (hit.part === 'body') {
      // Double-click a label to change its words where it stands.
      if (isLabel(item)) {
        select(item.id);
        runCommand('label.edit');
      }
      return;
    }
    if (hit.part !== 'vertex') return;
    // Double-click a control point to remove it.
    const without = itemKind(item.kind)?.removeHandle?.(item, hit.index);
    if (without) edit((b) => replaceItem(b, hit.id, [without]));
  },
  onKey(event) {
    if (event.metaKey || event.ctrlKey) return false;
    if (event.key === 'Tab' && surfaceFocused()) {
      // Tab steps through the marks on the map; past the last one it moves on to the next control.
      const ids = showing().map((item) => item.id);
      const at = ids.indexOf(selection.value[0] ?? '');
      const next = at < 0 ? (event.shiftKey ? ids.length - 1 : 0) : at + (event.shiftKey ? -1 : 1);
      const id = ids[next];
      if (!id) {
        keyboardOnMark.value = false;
        select(null);
        return false;
      }
      select(id);
      keyboardOnMark.value = true;
      return true;
    }
    const step: Record<string, Point> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const dir = step[event.key];
    // The arrow keys alone change phase. They move marks with Alt, or once Tab has reached a mark.
    if (!dir || !(event.altKey || keyboardOnMark.value)) return false;
    const ids = selectedEditable();
    const p = projection.peek();
    if (!ids.length || !p) return false;
    const px = event.shiftKey ? 10 : 1;
    const a = p.unproject([p.width / 2, p.height / 2]);
    const b = p.unproject([p.width / 2 + dir[0] * px, p.height / 2 + dir[1] * px]);
    edit((doc) => moved(doc, ids, b[0] - a[0], b[1] - a[1]), { key: `nudge:${ids.join(',')}` });
    return true;
  },
  draft(ctx) {
    const area = box.value;
    const project = (q: LonLat): Point => ctx.projection.project(q);
    if (!area) return snapMarkup(project);
    const x = Math.min(area.a[0], area.b[0]);
    const y = Math.min(area.a[1], area.b[1]);
    const w = Math.abs(area.a[0] - area.b[0]);
    const h = Math.abs(area.a[1] - area.b[1]);
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="rgba(47,98,217,.08)" stroke="#2f62d9" stroke-width="1.2" stroke-dasharray="4 3"/>`;
  },
});

const editing = canEdit;
const many = (n: number): string => (n === 1 ? 'mark' : `${n} marks`);

registerCommand({
  id: 'view.fit-selection',
  title: 'Fit selection',
  group: 'View',
  icon: 'fit',
  when: () => editing() && selection.value.length > 0,
  run() {
    fitMarks(
      selection.value.flatMap((id) => {
        const item = findItem(board.value, id);
        return item ? marks(item) : [];
      }),
    );
  },
});

registerCommand({
  id: 'edit.undo',
  title: 'Undo',
  group: 'Edit',
  icon: 'undo',
  shortcut: 'Mod+Z',
  when: editing,
  run: () => void undoEdit(),
});

registerCommand({
  id: 'edit.redo',
  title: 'Redo',
  group: 'Edit',
  icon: 'redo',
  shortcut: ['Shift+Mod+Z', 'Mod+Y'],
  when: editing,
  run: () => void redoEdit(),
});

registerCommand({
  id: 'edit.delete',
  title: 'Delete the selected mark',
  group: 'Edit',
  icon: 'bin',
  shortcut: ['Backspace', 'Delete'],
  when: () => editing() && selectedEditable().length > 0,
  run() {
    const ids = selectedEditable();
    if (edit((b) => deleteItems(b, ids))) toast('Deleted', 'Undo', () => void undoEdit());
  },
});

registerCommand({
  id: 'edit.duplicate',
  title: 'Duplicate the selected mark',
  group: 'Edit',
  icon: 'copy',
  shortcut: 'Mod+D',
  when: () => editing() && selectedEditable().length > 0,
  run() {
    const ids = selectedEditable();
    let copies: string[] = [];
    const done = edit((b) => {
      const result = duplicateItems(b, ids);
      copies = result.ids;
      return result.board;
    });
    if (done) setSelection(copies);
  },
});

// Copy and paste work within the app and from one board to the next while it stays open.
let clipboard: Item[] = [];
let pastes = 0;

/** True when the user has highlighted text on the page: then Copy means that text. */
function textSelected(): boolean {
  return typeof getSelection === 'function' && (getSelection()?.toString() ?? '') !== '';
}

function copySelection(): boolean {
  const ids = new Set(selection.value);
  const items = board.value.items.filter((item) => ids.has(item.id));
  if (!items.length) return false;
  clipboard = structuredClone(items);
  pastes = 0;
  return true;
}

registerCommand({
  id: 'edit.copy',
  title: 'Copy the selected marks',
  group: 'Edit',
  icon: 'copy',
  shortcut: 'Mod+C',
  when: () => selection.value.length > 0 && !textSelected(),
  run() {
    if (copySelection()) toast(`Copied ${many(clipboard.length)}`);
  },
});

registerCommand({
  id: 'edit.cut',
  title: 'Cut the selected marks',
  group: 'Edit',
  shortcut: 'Mod+X',
  when: () => editing() && selectedEditable().length > 0 && !textSelected(),
  run() {
    const ids = selectedEditable();
    setSelection(ids);
    if (copySelection()) edit((b) => deleteItems(b, ids));
  },
});

registerCommand({
  id: 'edit.paste',
  title: 'Paste',
  group: 'Edit',
  shortcut: 'Mod+V',
  when: () => editing() && clipboard.length > 0,
  run() {
    // Each paste lands a little further on, so repeated pastes do not stack up.
    pastes++;
    let copies: string[] = [];
    const done = edit((b) => {
      const result = pasteItems(b, clipboard, { east: 260 * pastes, north: -160 * pastes });
      copies = result.ids;
      return result.board;
    });
    if (done) setSelection(copies);
  },
});

registerCommand({
  id: 'edit.select-all',
  title: 'Select everything showing',
  group: 'Edit',
  shortcut: 'Mod+A',
  when: editing,
  run: () => setSelection(showing().map((item) => item.id)),
});

for (const [id, title, shortcut, to, icon] of [
  ['edit.forward', 'Bring forward', 'Mod+]', 'forward', 'front'],
  ['edit.backward', 'Send backward', 'Mod+[', 'backward', 'back'],
  ['edit.front', 'Bring to the front', 'Shift+Mod+}', 'front', 'front'],
  ['edit.back', 'Send to the back', 'Shift+Mod+{', 'back', 'back'],
] as const) {
  registerCommand({
    id,
    title,
    group: 'Edit',
    icon,
    shortcut,
    when: () => editing() && selectedEditable().length > 0,
    run: () => void edit((b) => reorderItems(b, selectedEditable(), to)),
  });
}

/** True when every selected mark is locked. */
export function selectionLocked(): boolean {
  const items = selection.value.map((id) => findItem(board.value, id)).filter((item) => !!item);
  return items.length > 0 && items.every((item) => isLocked(item));
}

registerCommand({
  id: 'edit.lock',
  title: 'Lock or unlock the selected marks',
  group: 'Edit',
  icon: 'lock',
  shortcut: 'Shift+Mod+L',
  when: () => editing() && selection.value.length > 0,
  run() {
    const lock = !selectionLocked();
    const ids = selection.value;
    if (edit((b) => setLocked(b, ids, lock))) toast(lock ? 'Locked in place' : 'Unlocked');
  },
});
