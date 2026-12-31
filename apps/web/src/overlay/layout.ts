// Screen-space layout. Only distances between features matter: panning the map must
// translate every label with the drawing, even when the DOM takes the fast pan path.
import type { Point } from '@talcmap/core';

export type DisplayMode = 'military' | 'balanced' | 'briefing';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function box(x: number, y: number, w: number, h: number): Box {
  return { left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 };
}

// A conservative advance for Geist without relying on a browser or installed fonts.
export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) {
    if (' ilI1.,:|!'.includes(ch)) em += 0.36;
    else if ('MWmw@'.includes(ch) || ch.charCodeAt(0) > 255) em += 1;
    else if (/[A-Z0-9]/.test(ch)) em += 0.71;
    else em += 0.59;
  }
  return Math.ceil(em * size);
}

const CELL = 64;
/** Store each box once per covered cell. Large imported shapes never allocate a world-sized grid. */
export class SpatialIndex<T> {
  private cells = new Map<string, T[]>();
  private large: T[] = [];
  private all: T[] = [];
  private visit(b: Box, add: T | undefined, match?: (item: T) => boolean): boolean {
    const x0 = Math.floor(b.left / CELL),
      x1 = Math.floor(b.right / CELL);
    const y0 = Math.floor(b.top / CELL),
      y1 = Math.floor(b.bottom / CELL);
    if (![x0, x1, y0, y1].every(Number.isSafeInteger) || (x1 - x0 + 1) * (y1 - y0 + 1) > 64) {
      if (add !== undefined) this.large.push(add);
      return match ? this.all.some(match) : false;
    }
    if (match && this.large.some(match)) return true;
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = x + ',' + y;
        const cell = this.cells.get(key);
        if (add !== undefined) {
          if (cell) cell.push(add);
          else this.cells.set(key, [add]);
        } else if (match && cell?.some(match)) return true;
      }
    return false;
  }
  add(bounds: Box, value: T): void {
    this.all.push(value);
    this.visit(bounds, value);
  }
  some(bounds: Box, match: (item: T) => boolean): boolean {
    return this.visit(bounds, undefined, match);
  }
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

interface Segment {
  a: Point;
  b: Point;
  bounds: Box;
  radius: number;
}

// After testing the coordinate axes, the only separating axis left is the line normal.
function crosses(q: Box, line: Segment): boolean {
  if (!overlaps(q, line.bounds)) return false;
  const { a, b, radius } = line;
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const distance = dy * (q.left + q.right - 2 * a[0]) - dx * (q.top + q.bottom - 2 * a[1]);
  return (
    Math.abs(distance) <=
    Math.abs(dy) * (q.right - q.left + 2 * radius) + Math.abs(dx) * (q.bottom - q.top + 2 * radius)
  );
}

export class LabelLayout {
  constructor(readonly mode: DisplayMode = 'military') {}
  sheet?: Box;
  readonly centres = new SpatialIndex<Point>();
  private occupied = new SpatialIndex<Box>();
  private strokes = new SpatialIndex<Segment>();
  readonly controlLabels = new Map<string, string>();
  readonly captions = new Map<
    string,
    { bounds: Box; secondary?: Box; leader?: [Point, Point]; svg: string }
  >();
  reserve(b: Box): void {
    this.occupied.add(b, b);
  }
  line(points: Point[], radius = 1): void {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!;
      const bounds = box(
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
        Math.abs(a[0] - b[0]) + 2 * radius,
        Math.abs(a[1] - b[1]) + 2 * radius,
      );
      this.strokes.add(bounds, { a, b, bounds, radius });
    }
  }
  onSheet(b: Box): boolean {
    const s = this.sheet;
    return !s || (b.left >= s.left && b.right <= s.right && b.top >= s.top && b.bottom <= s.bottom);
  }
  clear(b: Box, checkLines = true): boolean {
    if (!this.onSheet(b)) return false;
    return (
      !this.occupied.some(b, (other) => overlaps(b, other)) &&
      (!checkLines || !this.strokes.some(b, (line) => crosses(b, line)))
    );
  }
  /** Prefer an opening clear of both symbols and lines. Essential labels can cross a line. */
  place(candidates: Box[], essential = false): Box | undefined {
    const b =
      candidates.find((c) => this.clear(c)) ??
      (essential ? candidates.find((c) => this.clear(c, false)) : undefined);
    if (b) this.reserve(b);
    return b;
  }
}
