// Chinagraph: the freehand pen and its eraser. Draws with a mouse, a finger or a pen; keeps pen
// pressure with the stroke so the line swells and thins; offers three colours and three widths.
// Once a pen has been used, a finger pans the map instead of drawing, so a resting hand leaves no
// marks.

import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import type { Board, InkItem, LonLat, Point } from '@talcmap/core';
import {
  CHINAGRAPH,
  addInk,
  deleteItems,
  eraseStroke,
  findTalc,
  isInk,
  isItemVisible,
  isLocked,
  newId,
  replaceItem,
  roundLonLat,
  talcForMark,
} from '@talcmap/core';
import { distToPolyline } from '../../overlay/index.js';
import { board, cancelPreview, commitPreview, edit, preview } from '../../state/board.js';
import { cursor, phaseId } from '../../state/ui.js';
import type { BoardPointer, Tool } from '../../tools/registry.js';
import { registerTool } from '../../tools/registry.js';
import { Icon } from '../../ui/Icon.js';
import './chinagraph.css';
import './inspector.js';
import { INK_COLOURS, INK_WIDTHS, inkLine, inkMarkup, inkWidth } from './render.js';

/** The ink colour in the pen. */
export const inkColour = signal<string>(INK_COLOURS[0].colour);

/** The width of the pen, in screen pixels. */
export const penWidth = signal<number>(CHINAGRAPH.width);

/** True while the eraser is in hand instead of the pen. */
export const erasing = signal(false);

/** What the eraser takes: whole strokes it touches, or only the part under it. */
export const eraseMode = signal<'stroke' | 'part'>('stroke');

/** Radius of the eraser when rubbing out part of a stroke, in pixels. */
const ERASER = 10;

/** How long after a pen was last seen a finger still pans rather than draws. */
const PEN_MEMORY_MS = 5 * 60 * 1000;
let penSeen = -Infinity;

/** True when a pen has been used recently, so touches are a hand resting or moving the map. */
export function penInUse(now = Date.now()): boolean {
  return now - penSeen < PEN_MEMORY_MS;
}

/** Forgets that a pen was used (for tests). */
export function forgetPen(): void {
  penSeen = -Infinity;
}

interface Stroke {
  pts: LonLat[];
  pressure: number[];
  hasPressure: boolean;
  last: Point;
}

const stroke = signal<Stroke | null>(null);

// The eraser works on a copy of the board as the drag goes on, and records it as one edit.
let rubbing: { working: Board; changed: boolean } | null = null;

function canErase(b: Board, ink: InkItem): boolean {
  return !isLocked(ink) && !findTalc(b, ink.talc)?.locked && isItemVisible(b, ink, phaseId.value);
}

/** The board with the eraser put down at one point. */
function rub(b: Board, pointer: BoardPointer): Board {
  const project = (p: LonLat): Point => pointer.projection.project(p);
  let next = b;
  const gone: string[] = [];
  for (const item of b.items) {
    if (!isInk(item) || !canErase(b, item)) continue;
    const px = item.pts.map(project);
    if (eraseMode.value === 'stroke') {
      const reach = pointer.tolerance + inkWidth(item) / 2;
      if (distToPolyline(pointer.point, inkLine(px)) <= reach) gone.push(item.id);
      continue;
    }
    const pieces = eraseStroke(px, item.pressure, pointer.point, ERASER);
    if (!pieces) continue;
    const { pressure: _whole, ...rest } = item;
    next = replaceItem(
      next,
      item.id,
      pieces.map((piece, i) => ({
        ...rest,
        id: i === 0 ? item.id : newId(),
        pts: piece.pts.map((p) => roundLonLat(pointer.projection.unproject(p))),
        ...(piece.pressure
          ? { pressure: piece.pressure.map((v) => Math.round(v * 100) / 100) }
          : {}),
      })),
    );
  }
  return gone.length ? deleteItems(next, gone) : next;
}

function InkOptions(): JSX.Element {
  return (
    <>
      {!erasing.value &&
        INK_COLOURS.map((ink) => (
          <button
            type="button"
            class="t-ink"
            key={ink.colour}
            aria-label={ink.name}
            aria-pressed={ink.colour === inkColour.value}
            style={{ '--c': ink.colour }}
            onClick={() => {
              inkColour.value = ink.colour;
            }}
          />
        ))}
      {!erasing.value && (
        <span class="c-widths" role="group" aria-label="Width">
          {INK_WIDTHS.map((w) => (
            <button
              type="button"
              class="c-width"
              key={w.name}
              aria-label={`${w.name} line`}
              title={`${w.name} line`}
              aria-pressed={w.width === penWidth.value}
              onClick={() => {
                penWidth.value = w.width;
              }}
            >
              <i style={{ height: `${w.width}px` }} />
            </button>
          ))}
        </span>
      )}
      {erasing.value && (
        <span class="c-modes" role="group" aria-label="Eraser takes">
          {(
            [
              ['stroke', 'Whole strokes'],
              ['part', 'Parts'],
            ] as const
          ).map(([mode, label]) => (
            <button
              type="button"
              class="c-mode"
              key={mode}
              aria-pressed={eraseMode.value === mode}
              onClick={() => {
                eraseMode.value = mode;
              }}
            >
              {label}
            </button>
          ))}
        </span>
      )}
      <button
        type="button"
        class="c-erase"
        aria-label="Eraser"
        title="Eraser (E)"
        aria-pressed={erasing.value}
        onClick={() => {
          erasing.value = !erasing.value;
        }}
      >
        <Icon name="eraser" size={16} />
      </button>
    </>
  );
}

const ink: Tool = {
  id: 'ink',
  label: 'Chinagraph',
  icon: 'pen',
  shortcut: 'P',
  order: 60,
  cursor: 'crosshair',
  onDeactivate() {
    stroke.value = null;
    if (rubbing) cancelPreview();
    rubbing = null;
    erasing.value = false;
  },
  onDown(pointer) {
    if (pointer.pointerType === 'pen') penSeen = Date.now();
    // With a pen in use, a finger moves the map and a resting hand draws nothing.
    else if (pointer.pointerType === 'touch' && penInUse()) return 'pan';
    if (erasing.value) {
      const working = rub(board.value, pointer);
      rubbing = { working, changed: working !== board.value };
      if (rubbing.changed) preview(() => working);
      return 'capture';
    }
    stroke.value = {
      pts: [roundLonLat(pointer.lonLat)],
      pressure: [pointer.pressure ?? 0.5],
      hasPressure: pointer.pressure !== null,
      last: pointer.point,
    };
    return 'capture';
  },
  onDrag(pointer) {
    if (rubbing) {
      const working = rub(rubbing.working, pointer);
      if (working !== rubbing.working) {
        rubbing = { working, changed: true };
        preview(() => working);
      }
      return;
    }
    const s = stroke.value;
    if (!s) return;
    // A pen reports often enough to keep finer detail than a mouse does.
    const least = pointer.pointerType === 'pen' ? 1.4 : 2.5;
    if (Math.hypot(pointer.point[0] - s.last[0], pointer.point[1] - s.last[1]) < least) return;
    stroke.value = {
      pts: [...s.pts, roundLonLat(pointer.lonLat)],
      pressure: [...s.pressure, pointer.pressure ?? 0.5],
      hasPressure: s.hasPressure || pointer.pressure !== null,
      last: pointer.point,
    };
  },
  onUp() {
    if (rubbing) {
      const done = rubbing;
      rubbing = null;
      if (done.changed) commitPreview();
      else cancelPreview();
      return;
    }
    const s = stroke.value;
    stroke.value = null;
    if (!s || s.pts.length < 3) return;
    edit((b) =>
      addInk(b, {
        pts: s.pts,
        colour: inkColour.value,
        from: phaseId.value,
        talc: talcForMark(b, 'ink'),
        ...(penWidth.value === CHINAGRAPH.width ? {} : { width: penWidth.value }),
        ...(s.hasPressure ? { pressure: s.pressure.map((p) => Math.round(p * 100) / 100) } : {}),
      }),
    );
  },
  onCancel() {
    stroke.value = null;
    if (rubbing) cancelPreview();
    rubbing = null;
  },
  onHover(pointer) {
    if (pointer.pointerType === 'pen') penSeen = Date.now();
  },
  onKey(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key.toLowerCase() === 'e') {
      erasing.value = !erasing.value;
      return true;
    }
    return false;
  },
  draft(ctx) {
    if (erasing.value) {
      const at = cursor.value;
      if (!at) return '';
      const [x, y] = ctx.projection.project(at);
      const r = eraseMode.value === 'part' ? ERASER : 6;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="rgba(255,255,255,.55)" stroke="#101012" stroke-width="1.2"/>`;
    }
    const s = stroke.value;
    if (!s) return '';
    return inkMarkup(
      s.pts.map((p) => ctx.projection.project(p)),
      inkColour.value,
      penWidth.value,
      s.hasPressure ? s.pressure : undefined,
    );
  },
  Options: InkOptions,
};
// The hint says what is in hand: the pen or the eraser.
Object.defineProperty(ink, 'hint', {
  enumerable: true,
  get: () =>
    erasing.value
      ? eraseMode.value === 'part'
        ? 'Rub out parts of the ink.'
        : 'Rub out ink strokes.'
      : 'Draw freehand.',
});
registerTool(ink);
