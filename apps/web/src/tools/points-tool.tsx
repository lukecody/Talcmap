// A ready-made tool for graphics drawn point by point: click to add points, double-click or
// Enter to finish, Escape to start again. The built-in line, axis and objective tools are made
// with it, and so can any later multi-point graphic.

import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import type { LonLat, Point } from '@talcmap/core';
import { addGraphic, graphicType, newId, roundLonLat, talcForMark } from '@talcmap/core';
import { requestFieldFocus } from '../app/fields.js';
import { draftMarkup, graphicDef } from '../overlay/index.js';
import { edit } from '../state/board.js';
import { cursor, phaseId, select } from '../state/ui.js';
import { toast } from '../ui/toast.js';
import type { Tool } from './registry.js';
import { setTool } from './registry.js';

/** What {@link pointsTool} needs. */
export interface PointsToolOptions {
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
  /** The graphic type it draws. */
  type: string;
  /** What to tell the user while it is active. */
  hint: string;
}

/** Makes a tool that draws one multi-point graphic of a registered type. */
export function pointsTool(options: PointsToolOptions): Tool {
  const placed = signal<LonLat[]>([]);

  const finish = (): void => {
    const def = graphicType(options.type);
    const need = def?.minPoints ?? 2;
    const pts = placed.value;
    if (pts.length < need) {
      toast(`Add at least ${need} points`);
      return;
    }
    const id = newId();
    edit((board) =>
      addGraphic(board, {
        id,
        type: options.type,
        pts,
        from: phaseId.value,
        talc: talcForMark(board, 'graphic'),
      }),
    );
    placed.value = [];
    setTool('select');
    select(id);
    requestFieldFocus('name');
  };

  function Options(): JSX.Element | null {
    if (!placed.value.length) return null;
    return (
      <button type="button" class="t-hbtn" onClick={finish}>
        Finish
      </button>
    );
  }

  return {
    id: options.id,
    label: options.label,
    icon: options.icon,
    ...(options.shortcut ? { shortcut: options.shortcut } : {}),
    ...(options.order === undefined ? {} : { order: options.order }),
    cursor: 'crosshair',
    hint: options.hint,
    onDeactivate() {
      placed.value = [];
    },
    onDown(pointer) {
      const at = roundLonLat(pointer.lonLat);
      // Two presses in the same spot (a double click) add one point, not two.
      const last = placed.value[placed.value.length - 1];
      if (last) {
        const a = pointer.projection.project(last);
        if (Math.hypot(a[0] - pointer.point[0], a[1] - pointer.point[1]) <= 6) return 'capture';
      }
      placed.value = [...placed.value, at];
      return 'capture';
    },
    onDoubleClick() {
      if (placed.value.length) finish();
    },
    onKey(event) {
      if (event.key === 'Enter' && placed.value.length) {
        finish();
        return true;
      }
      if (event.key === 'Escape' && placed.value.length) {
        placed.value = [];
        return true;
      }
      if (event.key === 'Backspace' && placed.value.length) {
        placed.value = placed.value.slice(0, -1);
        return true;
      }
      return false;
    },
    draft(ctx) {
      const pts = placed.value;
      if (!pts.length) return '';
      const px: Point[] = pts.map((p) => ctx.projection.project(p));
      const at = cursor.value ? ctx.projection.project(cursor.value) : null;
      return draftMarkup(graphicDef(options.type), px, at, ctx);
    },
    Options,
  };
}
