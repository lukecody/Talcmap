// Text labels on the overlay. Pure; shared with the Talc Pack viewer.

import type { LabelItem, Point } from '@talcmap/core';
import { isLocked, roundLonLat } from '@talcmap/core';
import type { RenderContext } from '../../overlay/index.js';
import { box, textWidth } from '../../overlay/layout.js';
import { ACCENT, colour, num, registerItemKind, textAt } from '../../overlay/index.js';

/** Smallest and largest text size a label can have, in screen pixels. */
export const LABEL_SIZES = { min: 8, max: 72, standard: 12 } as const;

/** A label's text size in screen pixels. */
export function labelSize(label: Pick<LabelItem, 'size'>): number {
  return typeof label.size === 'number' && label.size >= 6 && label.size <= 96
    ? label.size
    : LABEL_SIZES.standard;
}

/** A label's rotation in degrees clockwise. */
export function labelRot(label: Pick<LabelItem, 'rot'>): number {
  return typeof label.rot === 'number' && Number.isFinite(label.rot) ? label.rot : 0;
}

interface Frame {
  /** Centre, in pixels. */
  c: Point;
  /** Half the width and half the height of the text, before rotation. */
  hw: number;
  hh: number;
  /** Rotation in degrees. */
  rot: number;
}

function frame(label: LabelItem, ctx: RenderContext): Frame {
  const size = labelSize(label);
  const w = Math.max(size, label.text.length * size * 0.6);
  return { c: ctx.projection.project(label.at), hw: w / 2, hh: size * 0.7, rot: labelRot(label) };
}

/** A point given in the label's own frame (x along the text, y down) as board pixels. */
function out(f: Frame, x: number, y: number): Point {
  const a = (f.rot * Math.PI) / 180;
  return [f.c[0] + x * Math.cos(a) - y * Math.sin(a), f.c[1] + x * Math.sin(a) + y * Math.cos(a)];
}

/** A board point in the label's own frame. */
function into(f: Frame, p: Readonly<Point>): Point {
  const a = (-f.rot * Math.PI) / 180;
  const dx = p[0] - f.c[0];
  const dy = p[1] - f.c[1];
  return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
}

/** How far above the text the rotate handle stands, in pixels. */
const STALK = 20;

registerItemKind<LabelItem>({
  kind: 'label',
  z: 40,
  reserve(label, ctx) {
    const { c, rot, hh } = frame(label, ctx);
    const w = textWidth(label.text, labelSize(label)) + 4;
    const sin = Math.abs(Math.sin((rot * Math.PI) / 180)),
      cos = Math.abs(Math.cos((rot * Math.PI) / 180));
    ctx.layout?.reserve(box(c[0], c[1], w * cos + 2 * hh * sin, w * sin + 2 * hh * cos));
  },
  render(label, ctx) {
    const [x, y] = ctx.projection.project(label.at);
    const options: { size: number; fill: string; rot?: number } = {
      size: labelSize(label),
      fill: colour(label.colour, '#101012'),
    };
    if (labelRot(label)) options.rot = labelRot(label);
    return { svg: textAt(x, y, label.text, options) };
  },
  hitTest(label, point, tolerance, ctx) {
    const f = frame(label, ctx);
    const [x, y] = into(f, point);
    const inside = Math.abs(x) <= f.hw + tolerance && Math.abs(y) <= f.hh + tolerance;
    return inside ? Math.hypot(x, y) : null;
  },
  highlight(label, ctx) {
    const f = frame(label, ctx);
    const top = out(f, 0, -f.hh - 2);
    const knob = out(f, 0, -f.hh - STALK);
    return (
      `<rect x="${num(f.c[0] - f.hw - 4)}" y="${num(f.c[1] - f.hh - 2)}" width="${num(f.hw * 2 + 8)}" height="${num(f.hh * 2 + 4)}" rx="5" fill="none" stroke="${ACCENT}" stroke-width="1.5" stroke-dasharray="4 3" transform="rotate(${num(f.rot)} ${num(f.c[0])} ${num(f.c[1])})"/>` +
      (isLocked(label)
        ? ''
        : `<path d="M${num(top[0])} ${num(top[1])}L${num(knob[0])} ${num(knob[1])}" stroke="${ACCENT}" stroke-width="1.2"/>`)
    );
  },
  handles(label, ctx) {
    if (isLocked(label)) return [];
    const f = frame(label, ctx);
    return [
      // Above the text: turn it. At its corner: make it bigger or smaller.
      { at: out(f, 0, -f.hh - STALK), index: 0, kind: 'vertex' },
      { at: out(f, f.hw + 6, f.hh + 4), index: 1, kind: 'vertex' },
    ];
  },
  reshape(label, move) {
    const c = move.projection.project(label.at);
    const p = move.projection.project(move.to);
    const dx = p[0] - c[0];
    const dy = p[1] - c[1];
    if (move.index === 0) {
      // The handle stands straight up from the text, so "up" is no rotation.
      let rot = Math.round((Math.atan2(dy, dx) * 180) / Math.PI + 90);
      if (rot > 180) rot -= 360;
      // Settle on level and upright when close.
      for (const stop of [0, 90, -90, 180]) if (Math.abs(rot - stop) <= 4) rot = stop;
      const { rot: _was, ...rest } = label;
      return rot === 0 ? rest : { ...rest, rot };
    }
    const reach = Math.hypot(dx, dy);
    const perSize = Math.hypot(Math.max(0.5, label.text.length * 0.3), 0.7);
    const size = Math.round(
      Math.max(LABEL_SIZES.min, Math.min(LABEL_SIZES.max, (reach - 6) / perSize)),
    );
    return { ...label, size };
  },
  describe(label) {
    return { title: label.text };
  },
  anchor(label) {
    return roundLonLat(label.at);
  },
});
