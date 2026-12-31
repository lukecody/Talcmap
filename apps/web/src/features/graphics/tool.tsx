// The tool that draws tactical graphics. One tool draws any type in the catalogue: it reads how
// many clicks the type's draw rule needs, shows the shape as it grows, and fills in the points
// that are not clicked (a width, a depth, an arrow tip).

import { signal } from '@preact/signals';
import type { ComponentType, JSX } from 'preact';
import type { LonLat, Point, TacticalGraphic } from '@talcmap/core';
import {
  DRAW_RULES,
  addGraphic,
  derivePoints,
  destination,
  distance,
  initialBearing,
  newId,
  roundLonLat,
  tacticalGraphic,
  talcForMark,
} from '@talcmap/core';
import { requestFieldFocus } from '../../app/fields.js';
import { projection } from '../../map/view.js';
import { draftMarkup, graphicDef } from '../../overlay/index.js';
import { edit } from '../../state/board.js';
import { cursor, phaseId, select } from '../../state/ui.js';
import type { BoardPointer, Tool } from '../../tools/registry.js';
import { setTool } from '../../tools/registry.js';
import { toast } from '../../ui/toast.js';
import { draftProps } from './render.js';
import { snapMark, snapMarkup, snapped } from './snap.js';

/** What to tell the user while a type is being drawn. */
export function drawHint(row: TacticalGraphic): string {
  if (row.hint) return row.hint;
  switch (row.rule) {
    case 'line':
      return 'Click to add points. Double-click or Enter to finish.';
    case 'area':
      return 'Click around the edge. Double-click or Enter to close it.';
    case 'axis':
      return 'Click from the start of the axis to its tip. Double-click or Enter to finish.';
    case 'point':
      return 'Click to place it.';
    case 'hook':
      return 'Click the arrow tip, then where it turns. Drag the third dot to set the hook.';
    default:
      return 'Click the two ends.';
  }
}

/** What {@link drawTool} needs. */
export interface DrawToolOptions {
  /** Tool id. */
  id: string;
  /** Tool name. */
  label: string;
  /** Icon name. */
  icon: string;
  /** Single-key shortcut. */
  shortcut?: string;
  /** Toolbar position. */
  order?: number;
  /** The graphic type it draws now. Read signals freely. */
  type: () => string;
  /** What to tell the user. The type's own hint when absent. */
  hint?: string;
  /** Called when a graphic has been drawn. */
  drawn?: (type: string) => void;
  /** Controls shown beside the hint, after Finish. */
  Extra?: ComponentType;
  /** A panel shown at the side while the tool is active. */
  Panel?: ComponentType;
  /** False while the panel is out of the way. */
  panelOpen?: () => boolean;
  /** Called when the tool becomes active. */
  onActivate?: () => void;
  /** Keys the tool's owner wants first. */
  onKey?: (event: KeyboardEvent) => boolean;
}

/** Makes a tool that draws graphics of a catalogued type. */
export function drawTool(options: DrawToolOptions): Tool {
  const placed = signal<LonLat[]>([]);
  // Where the next point would go: the pointer, or what it has snapped to.
  const ghost = signal<LonLat | null>(null);
  let press: Point | null = null;

  const rowNow = (): TacticalGraphic | undefined => tacticalGraphic(options.type());

  const reset = (): void => {
    placed.value = [];
    ghost.value = null;
    snapMark.value = null;
    press = null;
  };

  const finish = (): void => {
    const row = rowNow();
    const p = projection.peek();
    if (!row || !p) return;
    const spec = DRAW_RULES[row.rule];
    const clicked = placed.value;
    if (clicked.length < spec.clicks) {
      toast(`Add at least ${spec.clicks} points`);
      return;
    }
    // Work the unclicked points out on screen, where the rule's proportions are what is seen.
    const derived = derivePoints(
      row,
      clicked.map((q) => p.project(q)),
    );
    let pts: LonLat[] = derived.map((q, i) => clicked[i] ?? roundLonLat(p.unproject(q)));
    let props: Record<string, unknown> | undefined;
    if (row.rule === 'ring') props = { ...draftProps.ring };
    if (row.rule === 'sector') {
      const [centre, left, right] = pts;
      if (!centre || !left || !right) return;
      // Both limits reach the same range.
      const reach = distance(centre, left);
      pts = [centre, left, roundLonLat(destination(centre, initialBearing(centre, right), reach))];
    }
    const id = newId();
    const type = row.type;
    edit((board) =>
      addGraphic(board, {
        id,
        type,
        pts,
        from: phaseId.value,
        talc: talcForMark(board, 'graphic'),
        ...(row.unnamed ? { name: '' } : {}),
        ...(props ? { props } : {}),
      }),
    );
    reset();
    options.drawn?.(type);
    setTool('select');
    select(id);
    if (!row.unnamed) requestFieldFocus('name');
  };

  const place = (pointer: BoardPointer): LonLat => {
    const at = snapped(pointer);
    return at.snapped ? at.lonLat : roundLonLat(at.lonLat);
  };

  function Options(): JSX.Element | null {
    const row = rowNow();
    const open = row ? DRAW_RULES[row.rule].open === true : false;
    const Extra = options.Extra;
    return (
      <>
        {open && placed.value.length > 0 && (
          <button type="button" class="t-hbtn" onClick={finish}>
            Finish
          </button>
        )}
        {Extra && <Extra />}
      </>
    );
  }

  const tool: Tool = {
    id: options.id,
    label: options.label,
    icon: options.icon,
    ...(options.shortcut ? { shortcut: options.shortcut } : {}),
    ...(options.order === undefined ? {} : { order: options.order }),
    cursor: 'crosshair',
    onActivate() {
      reset();
      options.onActivate?.();
    },
    onDeactivate: reset,
    onDown(pointer) {
      const row = rowNow();
      if (!row) return 'pan';
      const spec = DRAW_RULES[row.rule];
      // Two presses in the same spot (a double click) add one point, not two.
      const last = placed.value[placed.value.length - 1];
      if (last) {
        const a = pointer.projection.project(last);
        if (Math.hypot(a[0] - pointer.point[0], a[1] - pointer.point[1]) <= 6) return 'capture';
      }
      placed.value = [...placed.value, place(pointer)];
      press = pointer.point;
      ghost.value = null;
      if (!spec.open && placed.value.length >= spec.clicks) finish();
      return 'capture';
    },
    onDrag(pointer) {
      ghost.value = place(pointer);
    },
    onUp(pointer) {
      const row = rowNow();
      const from = press;
      press = null;
      if (!row || !from || !placed.value.length) return;
      const spec = DRAW_RULES[row.rule];
      // Press, drag and let go places two points in one movement, which suits a finger.
      const far = Math.hypot(pointer.point[0] - from[0], pointer.point[1] - from[1]);
      if (spec.open || far < 14 || placed.value.length >= spec.clicks) return;
      placed.value = [...placed.value, place(pointer)];
      ghost.value = null;
      if (placed.value.length >= spec.clicks) finish();
    },
    onCancel() {
      press = null;
      ghost.value = null;
      snapMark.value = null;
    },
    onHover(pointer) {
      ghost.value = place(pointer);
    },
    onDoubleClick() {
      const row = rowNow();
      if (row && DRAW_RULES[row.rule].open && placed.value.length) finish();
    },
    onKey(event) {
      if (options.onKey?.(event)) return true;
      if (!placed.value.length) return false;
      if (event.key === 'Enter') {
        finish();
        return true;
      }
      if (event.key === 'Escape') {
        reset();
        return true;
      }
      if (event.key === 'Backspace') {
        placed.value = placed.value.slice(0, -1);
        return true;
      }
      return false;
    },
    draft(ctx) {
      const row = rowNow();
      if (!row) return '';
      const pts = placed.value;
      const next = ghost.value ?? cursor.value;
      // Before the first click only one-click graphics have anything to show.
      if (!pts.length && DRAW_RULES[row.rule].clicks > 1)
        return snapMarkup((q) => ctx.projection.project(q));
      const px: Point[] = pts.map((q) => ctx.projection.project(q));
      const at = next ? ctx.projection.project(next) : null;
      return (
        draftMarkup(graphicDef(row.type), px, at, ctx) +
        snapMarkup((q) => ctx.projection.project(q))
      );
    },
    Options,
    ...(options.Panel ? { Panel: options.Panel } : {}),
    ...(options.panelOpen ? { panelOpen: options.panelOpen } : {}),
  };
  // The hint follows the type being drawn, so it is read each time it is shown.
  Object.defineProperty(tool, 'hint', {
    enumerable: true,
    get: () => {
      if (options.hint) return options.hint;
      const row = rowNow();
      return row ? `${row.name}. ${drawHint(row)}` : undefined;
    },
  });
  return tool;
}
