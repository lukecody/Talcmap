// Chinagraph (freehand ink) on the overlay. Pure; shared with the Talc Pack viewer.
//
// A stroke made with a pen that reports pressure is drawn as a filled outline that swells and
// thins with the pressure (perfect-freehand works the outline out). A stroke without pressure, as
// a mouse or a finger makes, is an even line, exactly as before.

import { getStroke } from 'perfect-freehand';
import type { InkItem, Point } from '@talcmap/core';
import { CHINAGRAPH, spline, svgPath } from '@talcmap/core';
import type { RenderContext } from '../../overlay/index.js';
import { ACCENT, colour, distToPolyline, num, registerItemKind } from '../../overlay/index.js';

/** The pen colours, first is the default. */
export const INK_COLOURS = CHINAGRAPH.colours;

/** The pen widths on offer, in screen pixels. The middle one is the default. */
export const INK_WIDTHS = [
  { name: 'Fine', width: 2 },
  { name: 'Medium', width: CHINAGRAPH.width },
  { name: 'Bold', width: 6 },
] as const;

/** The stroke as drawn: smoothed when it has few points, as it comes when it has many. */
export function inkLine(pts: readonly Point[]): Point[] {
  return pts.length < 40 ? spline(pts, false, 5) : pts.map((p) => [p[0], p[1]]);
}

/** True when a stroke carries pen pressure that varies along it. */
export function hasPressure(
  pts: readonly unknown[],
  pressure: readonly number[] | undefined,
): pressure is readonly number[] {
  return (
    pressure !== undefined &&
    pressure.length === pts.length &&
    pressure.length > 1 &&
    pressure.every((p) => Number.isFinite(p))
  );
}

/**
 * The outline of a pressure stroke through points in pixels: a closed shape, wider where the pen
 * pressed harder. At pressure 0.5 it is `width` across.
 */
export function inkOutline(
  pts: readonly Point[],
  pressure: readonly number[],
  width: number,
): Point[] {
  const input = pts.map((p, i) => [p[0], p[1], Math.max(0.05, Math.min(1, pressure[i] ?? 0.5))]);
  return getStroke(input, {
    size: width,
    thinning: 0.62,
    smoothing: 0.5,
    streamline: 0.3,
    simulatePressure: false,
    last: true,
  }).map((p): Point => [p[0], p[1]]);
}

/** A closed outline as a smooth path: curves through the midpoints of its sides. */
function outlinePath(outline: readonly Point[]): string {
  const n = outline.length;
  if (n < 3) return '';
  const mid = (a: Point, b: Point): string => `${num((a[0] + b[0]) / 2)} ${num((a[1] + b[1]) / 2)}`;
  let d = `M${mid(outline[n - 1]!, outline[0]!)}`;
  for (let i = 0; i < n; i++) {
    const p = outline[i]!;
    d += `Q${num(p[0])} ${num(p[1])} ${mid(p, outline[(i + 1) % n]!)}`;
  }
  return d + 'Z';
}

/** Markup for a stroke through points given in pixels. */
export function inkMarkup(
  pts: readonly Point[],
  ink: string,
  width: number,
  pressure?: readonly number[],
): string {
  if (!pts.length) return '';
  const fill = colour(ink, INK_COLOURS[0].colour);
  if (hasPressure(pts, pressure)) {
    const d = outlinePath(inkOutline(pts, pressure, width));
    if (d) return `<path d="${d}" fill="${fill}" opacity=".88"/>`;
  }
  return `<path d="${svgPath(inkLine(pts), false, 1)}" fill="none" stroke="${fill}" stroke-width="${num(width, 2)}" stroke-linecap="round" stroke-linejoin="round" opacity=".88"/>`;
}

function project(ink: InkItem, ctx: RenderContext): Point[] {
  return ink.pts.map((p) => ctx.projection.project(p));
}

/** A stroke's width in screen pixels. */
export function inkWidth(ink: Pick<InkItem, 'width'>): number {
  return typeof ink.width === 'number' && ink.width > 0 && ink.width < 64
    ? ink.width
    : CHINAGRAPH.width;
}

registerItemKind<InkItem>({
  kind: 'ink',
  z: 30,
  render(ink, ctx) {
    if (!ink.pts.length) return null;
    return {
      svg: inkMarkup(
        project(ink, ctx),
        ink.colour ?? INK_COLOURS[0].colour,
        inkWidth(ink),
        ink.pressure,
      ),
    };
  },
  hitTest(ink, point, tolerance, ctx) {
    const d = distToPolyline(point, inkLine(project(ink, ctx)));
    return d <= tolerance + inkWidth(ink) / 2 ? d : null;
  },
  highlight(ink, ctx) {
    const pts = project(ink, ctx);
    if (pts.length < 2) return '';
    return `<path d="${svgPath(inkLine(pts), false, 1)}" fill="none" stroke="${ACCENT}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  },
  describe() {
    return { title: CHINAGRAPH.name };
  },
  anchor(ink) {
    return ink.pts[Math.floor(ink.pts.length / 2)] ?? null;
  },
});
