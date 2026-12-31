// Snapping: a point being placed or dragged jumps to a nearby control point or line of another
// graphic, so lines meet boundaries and corners meet corners. A setting switches it off, and so
// does holding Alt for one drag.

import { signal } from '@preact/signals';
import type { LonLat, Point, SnapResult, SnapTarget } from '@talcmap/core';
import { isGraphic, isItemVisible, snapPoint } from '@talcmap/core';
import { sceneInput } from '../../map/view.js';
import { PLAIN_LINE, graphicDef, sceneContext } from '../../overlay/index.js';
import { registerSetting, setting } from '../../state/settings.js';

registerSetting({
  key: 'graphics.snap',
  label: 'Snap to graphics',
  description:
    'Points you place or drag jump to nearby points and lines of other graphics. Hold Alt to switch it off for one drag.',
  default: true,
  ui: { kind: 'toggle' },
});

/** Where the last snap landed, for the marker drawn while placing or dragging. Null for none. */
export const snapMark = signal<{ at: LonLat; kind: SnapResult['kind'] } | null>(null);

/** How close a point must be to snap, in pixels: a little more for a finger. */
export function snapReach(pointerType: 'mouse' | 'touch' | 'pen'): number {
  return pointerType === 'touch' ? 16 : 10;
}

/** What {@link snapped} answers. */
export interface Snapped {
  /** The position to use. */
  lonLat: LonLat;
  /** True when it moved on to something. */
  snapped: boolean;
}

/**
 * The position a pointer should place: the nearest control point or line of another graphic when
 * one is within reach, otherwise where the pointer is. Sets {@link snapMark}.
 */
export function snapped(
  pointer: {
    point: Point;
    lonLat: LonLat;
    altKey: boolean;
    pointerType: 'mouse' | 'touch' | 'pen';
  },
  exclude: ReadonlySet<string> = new Set(),
): Snapped {
  const miss: Snapped = { lonLat: pointer.lonLat, snapped: false };
  const input = sceneInput();
  if (!input || pointer.altKey || setting<boolean>('graphics.snap').value === false) {
    snapMark.value = null;
    return miss;
  }
  const ctx = sceneContext(input);
  const targets: SnapTarget[] = [];
  const sources: LonLat[][] = [];
  for (const item of input.board.items) {
    if (!isGraphic(item) || exclude.has(item.id)) continue;
    if (!isItemVisible(input.board, item, input.phase.phase)) continue;
    const pts = item.pts.map((p) => ctx.projection.project(p));
    const def = graphicDef(item.type) ?? PLAIN_LINE;
    const line = def.outline(item, pts, ctx);
    const closed = def.outlineClosed ?? def.geometry === 'area';
    targets.push({
      points: pts,
      lines: line.length > 1 ? [closed ? [...line, line[0]!] : line] : [],
    });
    sources.push(item.pts);
  }
  const hit = snapPoint(pointer.point, targets, snapReach(pointer.pointerType));
  if (!hit) {
    snapMark.value = null;
    return miss;
  }
  let lonLat: LonLat = ctx.projection.unproject(hit.point);
  if (hit.kind === 'point') {
    // Use the other graphic's own coordinates, so the two points are exactly the same place.
    for (let t = 0; t < targets.length; t++) {
      const i = targets[t]!.points.findIndex((p) => p[0] === hit.point[0] && p[1] === hit.point[1]);
      if (i >= 0) {
        lonLat = sources[t]![i]!;
        break;
      }
    }
  }
  snapMark.value = { at: lonLat, kind: hit.kind };
  return { lonLat, snapped: true };
}

/** Markup for the snap marker, in board pixels. */
export function snapMarkup(project: (p: LonLat) => Point): string {
  const snap = snapMark.value;
  if (!snap) return '';
  const [x, y] = project(snap.at);
  // A closed diamond identifies an exact vertex, an open ring a point along a line.
  // The white casing keeps both legible across light and dark map features.
  const outline =
    snap.kind === 'point' ? 'M0 -9L9 0L0 9L-9 0Z' : 'M-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z';
  return (
    `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" fill="none" stroke-linejoin="round" data-snap="${snap.kind}">` +
    `<path d="${outline}" stroke="white" stroke-width="5"/>` +
    `<path d="${outline}" stroke="#1755be" stroke-width="2.5"/>` +
    '<circle r="2.8" fill="#1755be" stroke="white" stroke-width="1.5"/></g>'
  );
}
