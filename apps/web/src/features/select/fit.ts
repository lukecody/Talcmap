import type { Bounds, LonLat } from '@talcmap/core';
import { zoomForMetresPerPixel } from '@talcmap/core';
import { camera, liveMap, projection } from '../../map/view.js';
import { fitView } from '../../overlay/index.js';

// Work in board pixels. The inspector can be a side panel or a bottom sheet.
// Its layout offsets already describe its final position during the slide-in.
function clearFrame(board: HTMLElement, width: number, height: number) {
  let left = 0,
    top = 0,
    right = width,
    bottom = height;
  const inspector = board.querySelector<HTMLElement>('.t-insp');
  if (inspector) {
    if (inspector.offsetLeft) right = inspector.offsetLeft;
    else bottom = inspector.offsetTop;
  }
  const origin = board.querySelector('.t-surface')!.getBoundingClientRect();
  // Bars can be dragged. Trim the edge that costs the least map space for each.
  for (const bar of board.querySelectorAll(
    '.t-tools,.t-phase,.t-marking,.s-bar,.t-zoom,.t-read,.m-switch,.t-attr',
  )) {
    const rect = bar.getBoundingClientRect();
    const x = rect.left - origin.left,
      y = rect.top - origin.top;
    const r = x + rect.width,
      b = y + rect.height;
    if (!rect.width || !rect.height || x >= right || y >= bottom || r <= left || b <= top) continue;
    const costs = [
      (r - left) / (right - left),
      (right - x) / (right - left),
      (b - top) / (bottom - top),
      (bottom - y) / (bottom - top),
    ];
    const least = Math.min(...costs);
    if (least >= 1) continue;
    if (least === costs[0]) left = r;
    else if (least === costs[1]) right = x;
    else if (least === costs[2]) top = b;
    else bottom = y;
  }
  return { left, top, right, bottom };
}

/** Fit every vertex, including bends, in the exposed part of the map. */
export function fitMarks(points: readonly LonLat[]): void {
  const cam = camera();
  const p = projection.peek();
  const board = liveMap()?.getContainer().parentElement;
  const first = points[0];
  if (!cam || !p || !board || !first) return;
  const bounds: Bounds = [...first, ...first];
  for (const [lon, lat] of points) {
    bounds[0] = Math.min(bounds[0], lon);
    bounds[1] = Math.min(bounds[1], lat);
    bounds[2] = Math.max(bounds[2], lon);
    bounds[3] = Math.max(bounds[3], lat);
  }
  const { width, height } = p;
  const { left, top, right, bottom } = clearFrame(board, width, height);
  const w = right - left,
    h = bottom - top;
  const pad = Math.min(36, w / 8, h / 8);
  const view = fitView(bounds, w - 2 * pad, h - 2 * pad, 1);
  if (bounds[0] === bounds[2] && bounds[1] === bounds[3]) {
    view.zoom = Math.max(p.zoom, zoomForMetresPerPixel(first[1], 4));
  }
  cam.flyTo(view.centre, view.zoom, [(left + right) / 2, (top + bottom) / 2]);
}
