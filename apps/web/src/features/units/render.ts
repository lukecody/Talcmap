// Units on the overlay: the symbol at the unit's position for the phase, sliding during playback,
// with a trail from where it stood in the phase before. Pure; shared with the Talc Pack viewer.

import type { Board, LonLat, Point, UnitItem } from '@talcmap/core';
import { interpolatedPosition, positionAt, unitMove } from '@talcmap/core';
import type { RenderContext, SymbolImage } from '../../overlay/index.js';
import { box, textWidth, type Box, type LabelLayout } from '../../overlay/layout.js';
import { ACCENT, num, registerItemKind, textAt } from '../../overlay/index.js';
import { symbolTitle } from '../../state/symbols.js';
import type { LabelLevel } from './declutter.js';
import { labelLevel, shownSubject, symbolScale } from './declutter.js';

/** Where a unit is at the moment being drawn, and how solid. */
export function unitPlace(
  unit: UnitItem,
  ctx: Pick<RenderContext, 'board' | 'phase'>,
): { at: LonLat; opacity: number } | null {
  const { board, phase } = ctx;
  if (phase.tween) {
    return interpolatedPosition(board, unit, phase.tween.from, phase.phase, phase.tween.t);
  }
  const at = positionAt(board, unit, phase.phase);
  return at ? { at, opacity: 1 } : null;
}

interface UnitDrawing {
  sym: SymbolImage;
  s: number;
  compact: boolean;
  level: LabelLevel;
}
const drawings = new WeakMap<RenderContext, Map<UnitItem, UnitDrawing>>();

/** Keep the actual anchor fixed. Reduce dense frames locally and lay their names
 * out independently. Never strip an edited amplifier or a selected unit's text. */
export function unitDrawing(unit: UnitItem, ctx: RenderContext): UnitDrawing {
  let cache = drawings.get(ctx);
  if (!cache) {
    cache = new Map();
    drawings.set(ctx, cache);
  }
  const hit = cache.get(unit);
  if (hit) return hit;
  const selected = ctx.selection.has(unit.id);
  const metres = ctx.projection.metresPerPixel();
  const mode = ctx.displayMode ?? 'military';
  const level =
    selected || mode === 'military' ? 'full' : mode === 'briefing' ? 'bare' : labelLevel(metres);
  const place = unitPlace(unit, ctx);
  let s = ctx.scale * symbolScale(metres);
  let compact = false;
  if (
    ctx.layout &&
    place &&
    !selected &&
    !(level === 'full' && unit.mods && Object.keys(unit.mods).length)
  ) {
    const [x, y] = ctx.projection.project(place.at);
    let nearest = Infinity,
      skippedSelf = false;
    ctx.layout.centres.some(box(x, y, 220, 160), ([cx, cy]) => {
      const d = Math.max(Math.abs(cx - x), Math.abs(cy - y) * 1.12);
      if (d === 0 && !skippedSelf) {
        skippedSelf = true;
        return false;
      }
      nearest = Math.min(nearest, d);
      return nearest < 16;
    });
    s = Math.min(s, Math.max(0.42, s * 0.62, (nearest - 3) / 49));
    // The renderer supplies the frame. Lay out the designation separately even
    // at the widest scale, where optional amplifiers have dropped away.
    compact = true;
  }
  const drawing = {
    sym: ctx.symbols(shownSubject(unit, compact ? 'bare' : level)),
    s,
    compact,
    level,
  };
  cache.set(unit, drawing);
  return drawing;
}

// Search outwards by distance from the frame. Prefer a short leader
// over pushing text across the map just to avoid a single stroke.
function nearby(
  layout: LabelLayout,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
  width: number,
  height: number,
  adjacent: Box[],
): Box | undefined {
  for (const gap of [7, 21, 35, 49, 63, 77]) {
    const slots: Box[] = [];
    for (const side of [1, -1]) {
      slots.push(
        box(cx + side * (dx + gap), cy, width, height),
        box(cx, cy + side * (dy + gap), width, height),
      );
      for (const up of [1, -1]) {
        slots.push(
          box(cx + side * (dx + gap * 0.6), cy + up * (dy + gap * 0.6), width, height),
          box(cx + side * width * 0.55, cy + up * (dy + gap), width, height),
          box(cx + side * (dx + gap), cy + up * height, width, height),
        );
      }
    }
    // Try one short leader before allowing the text halo over a stroke.
    const target =
      gap === 7
        ? (layout.place(slots) ?? layout.place(adjacent, true) ?? layout.place(slots, true))
        : layout.place(slots, true);
    if (target) return target;
  }
  return undefined;
}

function unitCaption(unit: UnitItem, ctx: RenderContext): void {
  const layout = ctx.layout;
  if (!layout || !(unit.designation || unit.higher)) return;
  const { compact, level, s, sym } = unitDrawing(unit, ctx);
  if (!compact) return;
  const frame = unitBox(unit, ctx);
  if (!frame) return;
  const [x, y, w, h] = frame;
  const cx = x + w / 2,
    cy = y + h / 2;
  const ax = x + sym.ax * s,
    ay = y + sym.ay * s;
  const military = layout.mode === 'military';
  const size = ctx.scale < 0.8 ? 10 : 11.5;
  const title = unit.designation || unit.higher;
  const higher = unit.designation && unit.higher;
  const tw = textWidth(title, size),
    th = size + 4;
  const hw = textWidth(higher, size - 1);
  const nameAt = (px: number, py: number) => textAt(px - ax, py - ay, title, { size, weight: 700 });
  const parentAt = (px: number, py: number) =>
    textAt(px - ax, py - ay, higher, { size: size - 1, weight: 550, fill: '#373f49' });
  const detail = higher && (military || (level !== 'bare' && (w >= 30 || level === 'named')));
  // Prefer conventional designation on the left and higher formation on the
  // right, aligned with the bottom of the symbol. Reserve them as one decision.
  const baseline = y + h - th / 2;
  const left = box(x - tw / 2 - 4, baseline, tw + 6, th);
  const right = box(x + w + hw / 2 + 4, baseline, hw + 6, th);
  if (layout.clear(left) && (!detail || layout.clear(right))) {
    layout.reserve(left);
    if (detail) layout.reserve(right);
    layout.captions.set(unit.id, {
      bounds: left,
      secondary: detail ? right : undefined,
      svg:
        nameAt(x - tw / 2 - 4, baseline) + (detail ? parentAt(x + w + hw / 2 + 4, baseline) : ''),
    });
    return;
  }
  // If the normal fields won't fit, keep the ID and formation together.
  // Balanced can trade the second field for a shorter, unambiguous label.
  for (const include of detail ? (military ? [true] : [true, false]) : [false]) {
    const width = tw + 6 + (include ? hw + 5 : 0);
    const dx = (w + width) / 2 + 1,
      dy = (h + th) / 2 + 1;
    const adjacent = [
      box(cx + dx, cy, width, th),
      box(cx - dx, cy, width, th),
      box(cx, cy + dy, width, th),
      box(cx, cy - dy, width, th),
    ];
    let chosen = layout.place(adjacent);
    if (!chosen && include && !military) continue;
    let leader = '';
    let segment: [Point, Point] | undefined;
    if (!chosen) {
      chosen = nearby(layout, cx, cy, dx, dy, width, th, adjacent);
      if (!chosen) {
        // Preserve the name even on coincident features.
        chosen = adjacent.find((b) => layout.onSheet(b)) ?? adjacent[1]!;
        layout.reserve(chosen);
      } else if (!adjacent.includes(chosen)) {
        const ex = Math.max(chosen.left, Math.min(cx, chosen.right));
        const ey = Math.max(chosen.top, Math.min(cy, chosen.bottom));
        const sx = Math.max(x, Math.min(ex, x + w)),
          sy = Math.max(y, Math.min(ey, y + h));
        segment = [
          [sx, sy],
          [ex, ey],
        ];
        layout.line(segment);
        leader = `<path d="M${num(sx - ax)} ${num(sy - ay)}L${num(ex - ax)} ${num(ey - ay)}" stroke="#40464d" stroke-width="1"/>`;
      }
    }
    const ty = chosen.top + th / 2;
    const svg =
      leader +
      nameAt(chosen.left + 3 + tw / 2, ty) +
      (include ? parentAt(chosen.right - 3 - hw / 2, ty) : '');
    layout.captions.set(unit.id, { bounds: chosen, leader: segment, svg });
    return;
  }
}

/** The unit's drawing box in pixels: `[x, y, width, height]`. */
export function unitBox(
  unit: UnitItem,
  ctx: RenderContext,
): [number, number, number, number] | null {
  const place = unitPlace(unit, ctx);
  if (!place) return null;
  const { sym, s } = unitDrawing(unit, ctx);
  const [x, y] = ctx.projection.project(place.at);
  return [x - sym.ax * s, y - sym.ay * s, sym.width * s, sym.height * s];
}

/** A short name for a unit: its designation, then what it is. */
export function unitName(unit: Pick<UnitItem, 'sidc' | 'designation'>): string {
  return `${unit.designation ? unit.designation + ' · ' : ''}${symbolTitle(unit.sidc)}`;
}

const TRAIL = '#6b6c74';

function trail(a: Point, b: Point, scale: number): string | null {
  const gap = 30 * scale;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  if (l < gap) return null;
  const ux = dx / l;
  const uy = dy / l;
  const e: Point = [b[0] - ux * gap, b[1] - uy * gap];
  const back: Point = [e[0] - ux * 9, e[1] - uy * 9];
  const h = 6;
  const nx = -uy * h;
  const ny = ux * h;
  return (
    `<circle cx="${num(a[0])}" cy="${num(a[1])}" r="4" fill="none" stroke="${TRAIL}" stroke-width="1.4"/>` +
    `<path d="M${num(a[0])} ${num(a[1])}L${num(back[0])} ${num(back[1])}" stroke="${TRAIL}" stroke-width="2" stroke-dasharray="0.1 5" stroke-linecap="round"/>` +
    `<path d="M${num(back[0] + nx)} ${num(back[1] + ny)}L${num(e[0])} ${num(e[1])}L${num(back[0] - nx)} ${num(back[1] - ny)}" fill="none" stroke="${TRAIL}" stroke-width="1.6" stroke-linejoin="round"/>`
  );
}

registerItemKind<UnitItem>({
  kind: 'unit',
  z: 50,
  spans: false,
  centre(unit, ctx) {
    const place = unitPlace(unit, ctx);
    return place ? ctx.projection.project(place.at) : null;
  },
  reserve(unit, ctx) {
    const frame = unitBox(unit, ctx);
    if (!frame) return;
    const [x, y, w, h] = frame;
    ctx.layout?.reserve(box(x + w / 2, y + h / 2, w, h));
  },
  caption: unitCaption,
  render(unit, ctx) {
    const place = unitPlace(unit, ctx);
    if (!place) return null;
    const { sym, s } = unitDrawing(unit, ctx);
    const [x, y] = ctx.projection.project(place.at);
    const caption = ctx.layout?.captions.get(unit.id);
    const inverse = `translate(${num(sym.ax, 2)} ${num(sym.ay, 2)}) scale(${num(1 / s, 6)})`;
    return {
      svg: sym.svg + (caption ? `<g transform="${inverse}">${caption.svg}</g>` : ''),
      transform: `translate(${num(x)} ${num(y)}) scale(${num(s, 5)}) translate(${num(-sym.ax, 2)} ${num(-sym.ay, 2)})`,
      opacity: place.opacity,
    };
  },
  hitTest(unit, point, tolerance, ctx) {
    const box = unitBox(unit, ctx);
    if (!box) return null;
    const pad = tolerance / 2;
    const inside =
      point[0] >= box[0] - pad &&
      point[0] <= box[0] + box[2] + pad &&
      point[1] >= box[1] - pad &&
      point[1] <= box[1] + box[3] + pad;
    return inside
      ? Math.hypot(point[0] - (box[0] + box[2] / 2), point[1] - (box[1] + box[3] / 2))
      : null;
  },
  highlight(unit, ctx) {
    const box = unitBox(unit, ctx);
    if (!box) return '';
    return `<rect x="${num(box[0] - 5)}" y="${num(box[1] - 5)}" width="${num(box[2] + 10)}" height="${num(box[3] + 10)}" rx="8" fill="rgba(47,98,217,.05)" stroke="${ACCENT}" stroke-width="1.5"/>`;
  },
  extras(unit, ctx) {
    if (ctx.phase.tween) return [];
    const move = unitMove(ctx.board, unit, ctx.phase.phase);
    if (!move) return [];
    const svg = trail(
      ctx.projection.project(move.from),
      ctx.projection.project(move.to),
      ctx.scale,
    );
    return svg ? [{ name: 'trail', z: 45, svg, opacity: 0.75 }] : [];
  },
  describe(unit) {
    return unit.higher ? { title: unitName(unit), detail: unit.higher } : { title: unitName(unit) };
  },
  anchor(unit, board: Board, phaseId) {
    return (
      positionAt(board, unit, phaseId) ?? Object.values(unit.pos).find((p) => p !== null) ?? null
    );
  },
});
