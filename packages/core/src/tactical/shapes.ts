// The shape generators: control points in, lines and label anchors out. Each works on a flat
// plane with y down (see plane.ts) and takes `k`, the number of plane units in one screen pixel,
// so marks that are screen-sized (arrowheads on lines, wire crosses, label gaps) come out the same
// size in the editor (k = 1, pixels) and in an export (k = metres per pixel).
//
// These are our own drawings of the graphics in APP-6 / MIL-STD-2525, written from the published
// standards' descriptions. No code or data is taken from another implementation.

import { spline } from '../geo/curves.js';
import type { Point } from '../geo/types.js';
import {
  add,
  along,
  arc,
  areaCentre,
  circle,
  clamp,
  curve,
  dist,
  dot,
  hatch,
  head,
  inRing,
  lerp,
  mid,
  mul,
  offset,
  perp,
  polyLength,
  readable,
  signedArea,
  slice,
  stationAt,
  stations,
  sub,
  turn,
  unit,
  zigzag,
} from './plane.js';

/** One stroked (and perhaps filled) line of a shape. */
export interface ShapePath {
  /** The points. */
  d: Point[];
  /** True when the path closes back to its first point. */
  closed?: boolean;
  /** `solid` fills with the line colour, `tint` with a faint wash of it. No fill when absent. */
  fill?: 'solid' | 'tint';
  /** Always dashed, whatever the graphic's status (a probable line of deployment). */
  dash?: boolean;
  /** Never dashed, even when the graphic is planned (arrowheads, small marks). */
  firm?: boolean;
  /** Drawn thinner than the graphic's line (hatching). */
  hair?: boolean;
}

/** A piece of text that belongs to a shape. */
export interface ShapeLabel {
  /** Where the middle of the text goes (or its start or end, see `anchor`). */
  at: Point;
  /** The words. */
  text: string;
  /** Rotation in degrees clockwise on screen. Upright when absent. */
  rot?: number;
  /** Which part of the text sits on `at`. The middle when absent. */
  anchor?: 'start' | 'end';
  /** Text size in screen pixels. */
  size?: number;
  /** Font weight. */
  weight?: number;
}

/** A generated graphic on the plane. */
export interface Shape {
  /** Lines, bottom first. */
  paths: ShapePath[];
  /** Text. */
  labels: ShapeLabel[];
  /** True when the first path is a closed outline whose inside counts as part of the graphic. */
  solid?: boolean;
}

/** What a generator is given. */
export interface ShapeInput {
  /** Control points on the plane. */
  pts: readonly Readonly<Point>[];
  /** Plane units per screen pixel. */
  k: number;
  /** The whole label, for example `PL RED`. May hold line breaks. */
  label: string;
  /** The graphic's name on its own. */
  name: string;
}

/** Static settings a catalogue entry passes to its generator. */
export interface ShapeOptions {
  /** Line: where the label goes. */
  labels?: 'ends' | 'above-ends' | 'mid' | 'none';
  /** Line: what is drawn along it. Area: how the edge is drawn. */
  deco?: string;
  /** Arrow and axis: the head. */
  head?: 'single' | 'double' | 'aviation' | 'plain';
  /** Area: curve through the points. */
  smooth?: boolean;
  /** Area: `hatch` fills with diagonal lines. */
  fill?: 'hatch';
  /** Area: `M` writes M on the edges, `grid` scatters mine circles inside. */
  mines?: 'M' | 'grid' | 'both';
  /** The letter a task graphic carries. */
  letter?: string;
  /** Dashed whatever its status. */
  dashed?: boolean;
  /** Shape-specific variant. */
  variant?: string;
}

/** A shape generator. */
export type ShapeMaker = (input: ShapeInput, options: ShapeOptions) => Shape;

const EMPTY: Shape = { paths: [], labels: [] };
const LETTER = { size: 13, weight: 700 } as const;

const path = (d: Point[], extra: Omit<ShapePath, 'd'> = {}): ShapePath => ({ d, ...extra });
const pt = (p: Readonly<Point>): Point => [p[0], p[1]];

/** The side of a direction that reads as "above" on screen. */
function above(d: Readonly<Point>): Point {
  const n = perp(d);
  return n[1] < 0 || (n[1] === 0 && n[0] < 0) ? n : mul(n, -1);
}

function openHead(tip: Readonly<Point>, dir: Readonly<Point>, size: number): ShapePath {
  return path(head(tip, dir, size, 0.5), { firm: true });
}

function fullHead(tip: Readonly<Point>, dir: Readonly<Point>, size: number): ShapePath {
  return path(head(tip, dir, size, 0.45), { closed: true, fill: 'solid', firm: true });
}

/** A head size that follows the size of the shape but stays readable on screen. */
function headSize(length: number, k: number): number {
  return clamp(length * 0.16, 6 * k, 15 * k);
}

/** The frame of a three-point graphic: a bar P1-P2 and a third point off to one side of it. */
interface BarFrame {
  /** Middle of the bar. */
  m: Point;
  /** Unit vector along the bar, P1 to P2. */
  u: Point;
  /** Unit vector from the bar towards the third point. */
  n: Point;
  /** Length of the bar. */
  length: number;
  /** Distance of the third point from the bar's line. */
  depth: number;
}

function barFrame(pts: readonly Readonly<Point>[]): BarFrame {
  const a = pts[0]!;
  const b = pts[1]!;
  const u = unit(sub(b, a));
  const m = mid(a, b);
  const right = perp(u);
  const length = dist(a, b);
  const signed = pts[2] ? dot(sub(pts[2], m), right) : length * 0.5;
  return { m, u, n: signed < 0 ? mul(right, -1) : right, length, depth: Math.abs(signed) };
}

// ---------- lines ----------

function lineLabels(pts: readonly Readonly<Point>[], i: ShapeInput, o: ShapeOptions): ShapeLabel[] {
  const mode = o.labels ?? 'ends';
  if (!i.label || mode === 'none' || pts.length < 2) return [];
  const { k } = i;
  const n = pts.length;
  const total = polyLength(pts);
  if (mode === 'ends') {
    return [
      [pts[0]!, pts[1]!],
      [pts[n - 1]!, pts[n - 2]!],
    ].map(([a, b]) => ({ at: along(a!, unit(sub(a!, b!)), 16 * k), text: i.label }));
  }
  if (mode === 'mid') {
    const s = stationAt(pts, total / 2);
    return [{ at: along(s.p, above(s.d), 10 * k), text: i.label, rot: readable(s.d) }];
  }
  const inset = Math.min(total * 0.22, (14 + i.label.length * 3.6) * k);
  return [inset, total - inset].map((at) => {
    const s = stationAt(pts, at);
    return { at: along(s.p, above(s.d), 10 * k), text: i.label, rot: readable(s.d) };
  });
}

const line: ShapeMaker = (i, o) => {
  const pts = i.pts.map(pt);
  if (pts.length < 2) return EMPTY;
  const { k } = i;
  const paths: ShapePath[] = [];
  const base = (): void => void paths.push(path(pts, o.dashed ? { dash: true } : {}));
  switch (o.deco) {
    case 'flot': {
      // Half circles end to end, bulging to the left of the direction the line is drawn in.
      const total = polyLength(pts);
      const count = clamp(Math.round(total / (18 * k)), 1, 300);
      const step = total / count;
      const bumps: Point[] = [];
      for (let j = 0; j < count; j++) {
        const s = stationAt(pts, (j + 0.5) * step);
        const a = (Math.atan2(s.d[1], s.d[0]) * 180) / Math.PI;
        bumps.push(...arc(s.p, step / 2, a + 180, a + 360, 8));
      }
      paths.push(path(bumps));
      break;
    }
    case 'wire':
      for (const s of stations(pts, 17 * k)) {
        const h = 4.6 * k;
        for (const side of [1, -1]) {
          const v = add(mul(s.d, h), mul(perp(s.d), h * side));
          paths.push(path([sub(s.p, v), add(s.p, v)], { firm: true }));
        }
      }
      break;
    case 'concertina':
    case 'concertina3': {
      // Coils standing on the line. Triple: the coils sit between two lines.
      base();
      const triple = o.deco === 'concertina3';
      const r = 4 * k;
      if (triple) paths.push(path(offset(pts, -r * 2)));
      for (const s of stations(pts, 14 * k)) {
        const c = along(s.p, perp(s.d), -r);
        const coil = circle([0, 0], r, 16).map((q): Point =>
          add(c, add(mul(s.d, q[0] * 0.7), mul(perp(s.d), q[1]))),
        );
        paths.push(path(coil, { closed: true, firm: true }));
      }
      break;
    }
    case 'ditch':
    case 'ditch-open':
    case 'teeth': {
      base();
      const spaced = o.deco === 'teeth';
      const half = (spaced ? 4.5 : 5) * k;
      for (const s of stations(pts, (spaced ? 22 : 10) * k)) {
        paths.push(
          path(
            [
              along(s.p, s.d, -half),
              along(s.p, perp(s.d), -(spaced ? 8 : 7.5) * k),
              along(s.p, s.d, half),
            ],
            { closed: true, firm: true, ...(o.deco === 'ditch' ? { fill: 'solid' as const } : {}) },
          ),
        );
      }
      break;
    }
    default:
      base();
  }
  return { paths, labels: lineLabels(pts, i, o) };
};

/** A line with ticks across both ends: a linear target, and with FPF a final protective fire. */
const targetLine: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const d = unit(sub(b, a));
  const n = perp(d);
  const t = 8 * i.k;
  const up = above(d);
  const m = mid(a, b);
  const labels: ShapeLabel[] = [];
  if (o.variant === 'fpf') {
    labels.push({ at: along(m, up, 10 * i.k), text: 'FPF', rot: readable(d) });
    if (i.name) labels.push({ at: along(m, up, -10 * i.k), text: i.name, rot: readable(d) });
  } else if (i.label) labels.push({ at: along(m, up, 10 * i.k), text: i.label, rot: readable(d) });
  return {
    paths: [
      path([a, b]),
      path([along(a, n, -t), along(a, n, t)], { firm: true }),
      path([along(b, n, -t), along(b, n, t)], { firm: true }),
    ],
    labels,
  };
};

// ---------- arrows ----------

const arrow: ShapeMaker = (i, o) => {
  const pts = i.pts.map(pt);
  if (pts.length < 2) return EMPTY;
  const { k } = i;
  const n = pts.length;
  const tip = pts[n - 1]!;
  const d = unit(sub(tip, pts[n - 2]!));
  const size = 13 * k;
  const paths: ShapePath[] = [path(pts), openHead(tip, d, size)];
  if (o.head === 'double') paths.push(openHead(along(tip, d, -6.5 * k), d, size));
  const total = polyLength(pts);
  if (o.head === 'aviation') {
    // The bow tie that marks an aviation attack, a third of the way along.
    const s = stationAt(pts, total * 0.3);
    const b = 7 * k;
    for (const side of [1, -1]) {
      const back = along(s.p, s.d, b * side);
      paths.push(
        path([along(back, perp(s.d), -b * 0.6), s.p, along(back, perp(s.d), b * 0.6)], {
          closed: true,
          firm: true,
        }),
      );
    }
  }
  const labels: ShapeLabel[] = [];
  if (i.label) {
    const s = stationAt(pts, total * 0.55);
    labels.push({ at: along(s.p, above(s.d), 10 * k), text: i.label, rot: readable(s.d) });
  }
  return { paths, labels };
};

/**
 * The hollow arrow of the original axis of advance: a centre line with a fixed width on screen
 * (9 px half-width, 26 px head). Kept exactly as it was so old boards look the same.
 */
const axisFixed: ShapeMaker = (i) => {
  if (i.pts.length < 2) return EMPTY;
  const { k } = i;
  const centre = spline(i.pts, false, 10);
  const hw = 9 * k;
  const hl = 26 * k;
  const hwid = 19 * k;
  const total = polyLength(centre);
  const cut = Math.max(total - hl, total * 0.3);
  const shaft = slice(centre, 0, cut);
  const tip = centre[centre.length - 1]!;
  const normal = (j: number): Point => {
    const a = shaft[Math.max(0, j - 1)]!;
    const b = shaft[Math.min(shaft.length - 1, j + 1)]!;
    return perp(unit(sub(b, a)));
  };
  const left = shaft.map((p, j) => along(p, normal(j), hw));
  const right = shaft.map((p, j) => along(p, normal(j), -hw));
  const nn = normal(shaft.length - 1);
  const b = shaft[shaft.length - 1]!;
  const outline: Point[] = [
    ...left,
    along(b, nn, hwid),
    pt(tip),
    along(b, nn, -hwid),
    ...right.reverse(),
  ];
  const mi = Math.floor(shaft.length * 0.45);
  const m = shaft[mi]!;
  const m2 = shaft[Math.min(mi + 1, shaft.length - 1)]!;
  return {
    paths: [path(outline, { closed: true, fill: 'tint' })],
    labels: i.name ? [{ at: pt(m), text: i.name, rot: readable(sub(m2, m)), size: 10 }] : [],
    solid: true,
  };
};

/** Head length and signed half-width an axis's last point (its width point) gives it. */
export function axisHead(pts: readonly Readonly<Point>[]): { length: number; side: number } {
  const n = pts.length;
  if (n < 3) return { length: 0, side: 0 };
  const tip = pts[n - 2]!;
  const d = unit(sub(tip, pts[n - 3]!));
  const w = pts[n - 1]!;
  return { length: dot(sub(tip, w), d), side: dot(sub(w, tip), perp(d)) };
}

/** An axis of advance: a centre line from tail to tip, then one point that sets the head's size. */
const axis: ShapeMaker = (i, o) => {
  const n = i.pts.length;
  if (n < 3) return EMPTY;
  const { k } = i;
  const control = i.pts.slice(0, -1).map(pt);
  const centre = control.length > 2 ? spline(control, false, 10) : control;
  const total = polyLength(centre);
  if (total <= 0) return EMPTY;
  const tip = centre[centre.length - 1]!;
  const shape = axisHead(i.pts);
  const hl = clamp(shape.length, Math.min(total * 0.08, 4 * k), total * 0.85);
  const hw = Math.max(Math.abs(shape.side), 2 * k);
  const sw = hw * 0.5;
  const shaft = slice(centre, 0, total - hl);
  const neck = shaft[shaft.length - 1]!;
  const dn = unit(sub(tip, neck));
  const pn = perp(dn);
  let left = offset(shaft, -sw);
  let right = offset(shaft, sw);
  const shaftLength = polyLength(shaft);
  let flip = 1;
  if (o.variant === 'airborne' && shaftLength > 0) {
    // The two edges cross over once: the twist that marks an airborne or aviation axis.
    const s1 = shaftLength * 0.16;
    const s2 = Math.min(shaftLength * 0.34, s1 + Math.max(4 * sw, 10 * k));
    const before = slice(shaft, 0, s1);
    const after = slice(shaft, s2, shaftLength);
    left = [...offset(before, -sw), ...offset(after, sw)];
    right = [...offset(before, sw), ...offset(after, -sw)];
    flip = -1;
  }
  const outline: Point[] = [
    ...left,
    along(neck, pn, -hw * flip),
    pt(tip),
    along(neck, pn, hw * flip),
    ...right.reverse(),
  ];
  const paths: ShapePath[] = [path(outline, o.dashed ? { dash: true } : {})];
  if (o.head === 'double') {
    // Main attack: the shaft closes to a point inside the head.
    paths.push(path([along(neck, pn, -sw), along(neck, dn, hl * 0.55), along(neck, pn, sw)]));
  }
  const labels: ShapeLabel[] = [];
  if (i.label) {
    const s = stationAt(shaft, shaftLength * (o.variant === 'airborne' ? 0.62 : 0.5));
    labels.push({ at: s.p, text: i.label, rot: readable(s.d), size: 11 });
  }
  return { paths, labels };
};

// ---------- areas ----------

const area: ShapeMaker = (i, o) => {
  if (i.pts.length < 3)
    return i.pts.length === 2 ? { paths: [path(i.pts.map(pt))], labels: [] } : EMPTY;
  const { k } = i;
  const ring = o.smooth ? spline(i.pts, true, 8) : i.pts.map(pt);
  const total = polyLength(ring, true);
  const out = (d: Readonly<Point>): Point => (signedArea(ring) > 0 ? mul(perp(d), -1) : perp(d));
  const paths: ShapePath[] = [];
  const plain = (): void => void paths.push(path(ring, { closed: true, fill: 'tint' }));
  switch (o.deco) {
    case 'ticks':
      plain();
      for (const s of stations(ring, 13 * k, true, 6)) {
        paths.push(path([s.p, along(s.p, out(s.d), 9 * k)], { firm: true }));
      }
      break;
    case 'teeth':
      plain();
      for (const s of stations(ring, 17 * k, true, 6)) {
        paths.push(
          path([along(s.p, s.d, -4 * k), along(s.p, out(s.d), 7.5 * k), along(s.p, s.d, 4 * k)], {
            closed: true,
            firm: true,
          }),
        );
      }
      break;
    case 'battlement': {
      // A square wave round the edge, like the top of a castle wall.
      const count = clamp(Math.round(total / (9 * k) / 2) * 2, 8, 600);
      const step = total / count;
      const wall: Point[] = [];
      for (let j = 0; j < count; j++) {
        const s = stationAt(ring, j * step, true);
        const high = along(s.p, out(s.d), 5 * k);
        if (j % 2 === 0) wall.push(s.p, high);
        else wall.push(high, s.p);
      }
      paths.push(path(wall, { closed: true, fill: 'tint', firm: true }));
      break;
    }
    case 'zone': {
      // Flats with a tooth between each, pointing out of the area.
      const count = clamp(Math.round(total / (24 * k)), 6, 400);
      const step = total / count;
      const tooth = Math.min(step * 0.42, 10 * k);
      const edge: Point[] = [];
      for (let j = 0; j < count; j++) {
        const s0 = j * step;
        const peak = stationAt(ring, s0 + step - tooth / 2, true);
        edge.push(
          stationAt(ring, s0, true).p,
          stationAt(ring, s0 + step - tooth, true).p,
          along(peak.p, out(peak.d), 9 * k),
        );
      }
      paths.push(path(edge, { closed: true, fill: 'tint', firm: true }));
      break;
    }
    default:
      plain();
  }
  if (o.fill === 'hatch') {
    for (const stroke of hatch(ring, 9 * k)) paths.push(path(stroke, { hair: true, firm: true }));
  }
  const labels: ShapeLabel[] = [];
  if (o.mines === 'grid' || o.mines === 'both') {
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    const gap = Math.max(17 * k, Math.sqrt(Math.abs(signedArea(ring)) / 60));
    const r = Math.min(2.8 * k, gap / 5);
    for (let y = Math.min(...ys) + gap / 2; y < Math.max(...ys); y += gap) {
      for (let x = Math.min(...xs) + gap / 2; x < Math.max(...xs); x += gap) {
        if (!inRing([x, y], ring)) continue;
        paths.push(path(circle([x, y], r, 10), { closed: true, firm: true }));
      }
    }
  }
  if (o.mines === 'M' || o.mines === 'both') {
    const sides = i.pts.length <= 6 ? i.pts.length : 4;
    for (let j = 0; j < sides; j++) {
      const at =
        i.pts.length <= 6
          ? mid(i.pts[j]!, i.pts[(j + 1) % i.pts.length]!)
          : stationAt(ring, ((j + 0.5) * total) / sides, true).p;
      labels.push({ at, text: 'M', ...LETTER });
    }
  }
  const lines = i.label ? i.label.split('\n').filter(Boolean) : [];
  const c = areaCentre(ring);
  lines.forEach((text, j) => {
    labels.push({
      at: [c[0], c[1] + (j - (lines.length - 1) / 2) * 15 * k],
      text,
      size: 12.5,
      weight: 700,
    });
  });
  return { paths, labels, solid: true };
};

/** A circle from its centre and a point on its edge: a circular target. */
const round: ShapeMaker = (i) => {
  if (i.pts.length < 2) return EMPTY;
  const c = pt(i.pts[0]!);
  const r = dist(c, i.pts[1]!);
  return {
    paths: [path(circle(c, r, 64), { closed: true, fill: 'tint' })],
    labels: i.label ? [{ at: c, text: i.label, size: 12.5, weight: 700 }] : [],
    solid: true,
  };
};

// ---------- three-point graphics on a bar ----------

/** Block: a bar across the enemy's path with a stem back from its middle. */
const block: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const f = barFrame(i.pts);
  const end = along(f.m, f.n, f.depth);
  return {
    paths: [path([pt(i.pts[0]!), pt(i.pts[1]!)]), path([f.m, end])],
    labels: o.letter ? [{ at: mid(f.m, end), text: o.letter, ...LETTER }] : [],
  };
};

/**
 * The three-sided bracket of breach, bypass and canalise, and of the obstacle bypass marks: two
 * sides running forward from a rear line to the first two points.
 */
const bracket: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const { k } = i;
  const f = barFrame(i.pts);
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const ra = along(a, f.n, f.depth);
  const rb = along(b, f.n, f.depth);
  const forward = mul(f.n, -1);
  const paths: ShapePath[] = [];
  const rear = mid(ra, rb);
  if (o.variant === 'zigzag') {
    paths.push(
      path([a, ra]),
      path(zigzag(ra, rb, clamp(f.length * 0.08, 3 * k, 7 * k), 4)),
      path([rb, b]),
    );
  } else if (o.variant === 'barrier') {
    const gap = clamp(f.length * 0.05, 2 * k, 5 * k);
    const tick = clamp(f.length * 0.12, 4 * k, 9 * k);
    const g1 = along(rear, f.u, -gap);
    const g2 = along(rear, f.u, gap);
    paths.push(path([a, ra, g1]), path([g2, rb, b]));
    for (const g of [g1, g2])
      paths.push(path([along(g, f.n, -tick), along(g, f.n, tick)], { firm: true }));
  } else paths.push(path([a, ra, rb, b]));
  const size = headSize(Math.max(f.length, f.depth), k);
  [a, b].forEach((end, j) => {
    const outward = mul(f.u, j === 0 ? -1 : 1);
    if (o.head === 'single') paths.push(openHead(end, forward, size));
    else if (o.head === 'plain') paths.push(fullHead(end, forward, size));
    else {
      // A short tick across each end: splayed outwards for breach, inwards for canalise.
      const lean = o.deco === 'in' ? sub(forward, outward) : add(forward, outward);
      const h = mul(unit(lean), size * 0.75);
      paths.push(path([sub(end, h), add(end, h)], { firm: true }));
    }
  });
  return { paths, labels: o.letter ? [{ at: rear, text: o.letter, ...LETTER }] : [] };
};

/** Clear: three arrows side by side running up to a line. */
const clear: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const f = barFrame(i.pts);
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const size = headSize(Math.max(f.length, f.depth), i.k);
  const paths: ShapePath[] = [path([a, b])];
  for (const t of [0.15, 0.5, 0.85]) {
    const tip = lerp(a, b, t);
    paths.push(path([along(tip, f.n, f.depth), tip]), openHead(tip, mul(f.n, -1), size));
  }
  return {
    paths,
    labels: o.letter ? [{ at: along(f.m, f.n, f.depth * 0.55), text: o.letter, ...LETTER }] : [],
  };
};

/** Penetrate: an arrow running up to the middle of a bar. */
const penetrate: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const f = barFrame(i.pts);
  const tail = along(f.m, f.n, f.depth);
  return {
    paths: [
      path([pt(i.pts[0]!), pt(i.pts[1]!)]),
      path([tail, f.m]),
      openHead(f.m, mul(f.n, -1), headSize(Math.max(f.length, f.depth), i.k)),
    ],
    labels: o.letter ? [{ at: mid(tail, f.m), text: o.letter, ...LETTER }] : [],
  };
};

/** Attack by fire: a base line with its ends swept back, and an arrow out of its middle. */
const attackByFire: ShapeMaker = (i) => {
  if (i.pts.length < 2) return EMPTY;
  const f = barFrame(i.pts);
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const tip = along(f.m, f.n, f.depth);
  const flare = clamp(f.length * 0.3, 5 * i.k, 40 * i.k);
  const back = mul(f.n, -1);
  return {
    paths: [
      path([along(a, unit(sub(back, f.u)), flare), a, b, along(b, unit(add(back, f.u)), flare)]),
      path([f.m, tip]),
      openHead(tip, f.n, headSize(f.depth, i.k)),
    ],
    labels: [],
  };
};

/** Support by fire: a base line with its ends swept back and an arrow from each end. */
const supportByFire: ShapeMaker = (i) => {
  if (i.pts.length < 4) return attackByFire(i, {});
  const [a, b, ta, tb] = i.pts.map(pt) as [Point, Point, Point, Point];
  const u = unit(sub(b, a));
  const right = perp(u);
  const side = dot(sub(ta, a), right) + dot(sub(tb, b), right) < 0 ? -1 : 1;
  const back = mul(right, -side);
  const length = dist(a, b);
  const flare = clamp(length * 0.3, 5 * i.k, 40 * i.k);
  const size = headSize(Math.max(dist(a, ta), dist(b, tb)), i.k);
  return {
    paths: [
      path([along(a, unit(sub(back, u)), flare), a, b, along(b, unit(add(back, u)), flare)]),
      path([a, ta]),
      path([b, tb]),
      openHead(ta, sub(ta, a), size),
      openHead(tb, sub(tb, b), size),
    ],
    labels: [],
  };
};

/** Ambush: a bow with feathers on its back, and an arrow out of its middle. */
const ambush: ShapeMaker = (i) => {
  if (i.pts.length < 2) return EMPTY;
  const f = barFrame(i.pts);
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const belly = along(f.m, f.n, f.length * 0.2);
  const tip = along(f.m, f.n, Math.max(f.depth, f.length * 0.25));
  const bow = curve(a, along(f.m, f.n, f.length * 0.4), b, 20);
  const feather = clamp(f.length * 0.14, 3 * i.k, 12 * i.k);
  const paths: ShapePath[] = [
    path(bow),
    path([belly, tip]),
    openHead(tip, f.n, headSize(f.depth, i.k)),
  ];
  for (let j = 2; j <= 18; j += 4) {
    paths.push(path([bow[j]!, along(bow[j]!, f.n, -feather)], { firm: true }));
  }
  return { paths, labels: [] };
};

/** Infiltration lane: two lines either side of a centre line, the name between them. */
const lanes: ShapeMaker = (i) => {
  if (i.pts.length < 2) return EMPTY;
  const f = barFrame(i.pts);
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const w = Math.max(f.depth, 3 * i.k);
  const right = perp(f.u);
  return {
    paths: [
      path([along(a, right, w), along(b, right, w)]),
      path([along(a, right, -w), along(b, right, -w)]),
    ],
    labels: i.label
      ? [{ at: f.m, text: i.label, rot: readable(f.u), size: 12.5, weight: 700 }]
      : [],
  };
};

/** Bridge or gap, and ford: two lines facing each other across what is being crossed. */
const crossing: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const f = barFrame(i.pts);
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const across = mul(f.n, Math.max(f.depth, 3 * i.k) * 2);
  if (o.variant === 'ford') {
    return {
      paths: [path([a, b], { dash: true }), path([add(a, across), add(b, across)], { dash: true })],
      labels: [],
    };
  }
  const flare = clamp(f.length * 0.2, 4 * i.k, 14 * i.k);
  const wing = (p: Point, end: number, away: number): Point =>
    add(p, mul(unit(add(mul(f.u, end), mul(f.n, away))), flare));
  return {
    paths: [
      path([wing(a, -1, -1), a, b, wing(b, 1, -1)]),
      path([
        wing(add(a, across), -1, 1),
        add(a, across),
        add(b, across),
        wing(add(b, across), 1, 1),
      ]),
    ],
    labels: i.label ? [{ at: add(f.m, mul(across, 0.5)), text: i.label, rot: readable(f.u) }] : [],
  };
};

/** Disrupt: a spine with three arrows of different lengths, the middle one starting behind it. */
const disrupt: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const f = barFrame(i.pts);
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const size = headSize(Math.max(f.length, f.depth), i.k);
  const tip = o.variant === 'effect' ? fullHead : openHead;
  const long = along(a, f.n, f.depth);
  const middle = along(f.m, f.n, f.depth * 0.65);
  const short = along(b, f.n, f.depth * 0.42);
  return {
    paths: [
      path([a, b]),
      path([a, long]),
      path([along(f.m, f.n, -f.depth * 0.25), middle]),
      path([b, short]),
      tip(long, f.n, size),
      tip(middle, f.n, size),
      tip(short, f.n, size),
    ],
    labels: o.letter ? [{ at: along(f.m, f.n, f.depth * 0.25), text: o.letter, ...LETTER }] : [],
  };
};

// ---------- graphics with a hook ----------

/**
 * Delay, withdraw, retire and relief in place: an arrow, then a half-circle from its far end round
 * to the third point.
 */
const hook: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const tip = pt(i.pts[0]!);
  const bend = pt(i.pts[1]!);
  const d = unit(sub(bend, tip));
  const length = dist(tip, bend);
  const end = i.pts[2] ? pt(i.pts[2]) : along(bend, perp(d), length * 0.45);
  const c = mid(bend, end);
  const r = dist(bend, end) / 2;
  const start = (Math.atan2(bend[1] - c[1], bend[0] - c[0]) * 180) / Math.PI;
  // Sweep round the far side, away from the arrow.
  const clockwise = dot(perp(sub(bend, c)), d) > 0;
  const size = headSize(length, i.k);
  const paths: ShapePath[] = [
    path([tip, bend]),
    path(arc(c, r, start, start + (clockwise ? 180 : -180), 20)),
    openHead(tip, mul(d, -1), size),
  ];
  const labels: ShapeLabel[] = [];
  if (o.variant === 'relief') {
    paths.push(path([along(end, d, -length), end]), openHead(end, d, size));
    if (o.letter) labels.push({ at: along(c, d, -length * 0.5), text: o.letter, ...LETTER });
  } else if (o.letter) labels.push({ at: mid(tip, bend), text: o.letter, ...LETTER });
  return { paths, labels };
};

/** Turn: a quarter circle from the first point to an arrowhead at the second. */
const turnShape: ShapeMaker = (i) => {
  if (i.pts.length < 2) return EMPTY;
  const tail = pt(i.pts[0]!);
  const tip = pt(i.pts[1]!);
  const chord = dist(tail, tip);
  if (chord <= 0) return EMPTY;
  const u = unit(sub(tip, tail));
  const side = i.pts[2] && dot(sub(i.pts[2], tail), perp(u)) < 0 ? -1 : 1;
  // The centre sits on the other side of the chord from the bulge.
  const c = along(mid(tail, tip), perp(u), (-side * chord) / 2);
  const r = chord / Math.SQRT2;
  const a0 = (Math.atan2(tail[1] - c[1], tail[0] - c[0]) * 180) / Math.PI;
  const a1 = (Math.atan2(tip[1] - c[1], tip[0] - c[0]) * 180) / Math.PI;
  // The short way round from tail to tip: a quarter turn.
  const sweep = arc(c, r, a0, a0 + ((((a1 - a0) % 360) + 540) % 360) - 180, 14);
  const last = sweep[sweep.length - 1]!;
  return {
    paths: [path(sweep), fullHead(tip, sub(last, sweep[sweep.length - 2]!), headSize(chord, i.k))],
    labels: [],
  };
};

// ---------- two-point graphics ----------

/** Fix: an arrow whose middle is a zigzag. */
const fix: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const tail = pt(i.pts[0]!);
  const tip = pt(i.pts[1]!);
  const length = dist(tail, tip);
  const d = unit(sub(tip, tail));
  const from = lerp(tail, tip, o.letter ? 0.3 : 0.2);
  const to = lerp(tail, tip, 0.76);
  const amp = clamp(length * 0.09, 3 * i.k, 12 * i.k);
  return {
    paths: [
      path([tail, ...zigzag(from, to, amp, o.letter ? 4 : 2), tip]),
      openHead(tip, d, headSize(length, i.k)),
    ],
    labels: o.letter
      ? [{ at: along(lerp(tail, tip, 0.14), above(d), 10 * i.k), text: o.letter, ...LETTER }]
      : [],
  };
};

/** Follow and assume, follow and support: a boxed tail, a shaft and a broad head. */
const follow: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const tail = pt(i.pts[0]!);
  const tip = pt(i.pts[1]!);
  const length = dist(tail, tip);
  const d = unit(sub(tip, tail));
  const n = perp(d);
  const h = clamp(length * 0.09, 4 * i.k, 16 * i.k);
  const box = Math.min(length * 0.28, h * 3.4);
  const at = (x: number, y: number): Point => add(along(tail, d, x), mul(n, y));
  const head2 = h * 1.9;
  const support = o.variant === 'support';
  const boxPath: Point[] = [at(0, -h), at(box * 0.72, -h), at(box, 0), at(box * 0.72, h), at(0, h)];
  if (support) boxPath.push(at(box * 0.28, 0));
  const paths: ShapePath[] = [path(boxPath, { closed: true })];
  if (support) {
    paths.push(
      path([at(box, 0), at(length - head2, 0)]),
      path([at(length - head2, -h * 1.15), tip, at(length - head2, h * 1.15)], {
        closed: true,
        fill: 'solid',
        firm: true,
      }),
    );
  } else {
    const band = h * 0.6;
    paths.push(
      path([at(box, 0), at(length - band, 0)], { dash: true }),
      path(
        [
          at(length - head2, -h * 1.5),
          tip,
          at(length - head2, h * 1.5),
          at(length - head2 - band, h * 1.5),
          at(length - band, 0),
          at(length - head2 - band, -h * 1.5),
        ],
        { closed: true, firm: true },
      ),
    );
  }
  return { paths, labels: [] };
};

/**
 * Isolate, occupy and secure: most of a circle round the first point, starting at the second, with
 * the mark that tells them apart at its far end.
 */
const circuit: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const c = pt(i.pts[0]!);
  const start = pt(i.pts[1]!);
  const r = dist(c, start);
  if (r <= 0) return EMPTY;
  const a0 = (Math.atan2(start[1] - c[1], start[0] - c[0]) * 180) / Math.PI;
  const sweep = arc(c, r, a0, a0 + 330, 44);
  const end = sweep[sweep.length - 1]!;
  const d = unit(sub(end, sweep[sweep.length - 2]!));
  const size = clamp(r * 0.32, 5 * i.k, 14 * i.k);
  const paths: ShapePath[] = [path(sweep)];
  if (o.variant === 'occupy') {
    for (const side of [45, -45]) {
      const v = mul(turn(d, side), size * 0.8);
      paths.push(path([sub(end, v), add(end, v)], { firm: true }));
    }
  } else paths.push(openHead(end, d, size));
  if (o.variant === 'isolate') {
    // Teeth pointing in at whatever is being cut off.
    for (let j = 0; j < 8; j++) {
      const a = a0 + 20 + j * 40;
      const [p, q] = arc(c, r, a - 7, a + 7, 1) as [Point, Point];
      paths.push(path([p, arc(c, r * 0.76, a, a, 1)[0]!, q], { firm: true }));
    }
  }
  const at = arc(c, r, a0 + 165, a0 + 165, 1)[0]!;
  return { paths, labels: o.letter ? [{ at, text: o.letter, ...LETTER }] : [] };
};

/** Seize: a circle on the unit, and a curved arrow from it to the ground to be taken. */
const seize: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const c = pt(i.pts[0]!);
  const tip = pt(i.pts[1]!);
  const reach = dist(c, tip);
  if (reach <= 0) return EMPTY;
  const r = i.pts[2] ? clamp(dist(c, i.pts[2]), 2 * i.k, reach * 0.8) : reach * 0.2;
  const d = unit(sub(tip, c));
  const from = along(c, turn(d, -40), r);
  const pull = along(mid(from, tip), perp(d), -reach * 0.22);
  const sweep = curve(from, pull, tip, 18);
  return {
    paths: [
      path(circle(c, r, 36), { closed: true }),
      path(sweep),
      openHead(tip, sub(tip, sweep[sweep.length - 2]!), headSize(reach, i.k)),
    ],
    labels: o.letter ? [{ at: sweep[9]!, text: o.letter, ...LETTER }] : [],
  };
};

/** Cover, guard and screen: a lightning-bolt arrow out to each flank, lettered at the inner ends. */
const security: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const ia = i.pts[2] ? pt(i.pts[2]) : lerp(a, b, 0.38);
  const ib = i.pts[3] ? pt(i.pts[3]) : lerp(a, b, 0.62);
  const paths: ShapePath[] = [];
  const labels: ShapeLabel[] = [];
  for (const [inner, tip, other] of [
    [ia, a, ib],
    [ib, b, ia],
  ] as const) {
    const length = dist(inner, tip);
    if (length <= 0) continue;
    const d = unit(sub(tip, inner));
    const kink = clamp(length * 0.1, 2 * i.k, 9 * i.k);
    const bolt: Point[] = [
      inner,
      along(lerp(inner, tip, 0.58), perp(d), kink),
      along(lerp(inner, tip, 0.42), perp(d), -kink),
      tip,
    ];
    paths.push(path(bolt), openHead(tip, sub(tip, bolt[2]!), headSize(length, i.k)));
    if (o.letter) {
      const inward = dist(inner, other) > 0 ? unit(sub(other, inner)) : mul(d, -1);
      labels.push({ at: along(inner, inward, 10 * i.k), text: o.letter, ...LETTER });
    }
  }
  return { paths, labels };
};

/** Principal direction of fire and search area: two arrows fanning out from one point. */
const fan: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const apex = pt(i.pts[0]!);
  const paths: ShapePath[] = [];
  for (const raw of i.pts.slice(1, 3)) {
    const tip = pt(raw);
    const length = dist(apex, tip);
    if (length <= 0) continue;
    const d = unit(sub(tip, apex));
    if (o.variant === 'search') {
      const kink = clamp(length * 0.12, 3 * i.k, 14 * i.k);
      const bolt: Point[] = [
        apex,
        along(lerp(apex, tip, 0.6), perp(d), kink),
        along(lerp(apex, tip, 0.4), perp(d), -kink),
        tip,
      ];
      paths.push(path(bolt), fullHead(tip, sub(tip, bolt[2]!), headSize(length, i.k)));
    } else paths.push(path([apex, tip]), openHead(tip, d, headSize(length, i.k)));
  }
  return { paths, labels: [] };
};

/** Lane: a line through the obstacle with both ends splayed open. */
const lane: ShapeMaker = (i) => {
  if (i.pts.length < 2) return EMPTY;
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const d = unit(sub(b, a));
  const length = dist(a, b);
  const flare = clamp(length * 0.14, 5 * i.k, 12 * i.k);
  const wing = (p: Point, end: number, side: number): Point =>
    add(p, mul(unit(add(mul(d, end), mul(perp(d), side))), flare));
  return {
    paths: [
      path([a, b]),
      path([wing(a, -1, -1), a, wing(a, -1, 1)], { firm: true }),
      path([wing(b, 1, -1), b, wing(b, 1, 1)], { firm: true }),
    ],
    labels: i.label
      ? [{ at: along(mid(a, b), above(d), 10 * i.k), text: i.label, rot: readable(d) }]
      : [],
  };
};

/** Roadblock: a double line across the road; crossed by a second when it is complete. */
const roadblock: ShapeMaker = (i, o) => {
  if (i.pts.length < 2) return EMPTY;
  const a = pt(i.pts[0]!);
  const b = pt(i.pts[1]!);
  const length = dist(a, b);
  // Close enough together that a press between the two lines lands on the graphic.
  const gap = clamp(length * 0.09, 2 * i.k, 5 * i.k);
  const pair = (p: Point, q: Point): ShapePath[] => {
    const n = mul(perp(unit(sub(q, p))), gap);
    const dash = o.dashed ? { dash: true } : {};
    return [path([add(p, n), add(q, n)], dash), path([sub(p, n), sub(q, n)], dash)];
  };
  if (o.variant !== 'complete') return { paths: pair(a, b), labels: [] };
  // Complete: two double lines crossed, leaning either side of the line that was drawn.
  const m = mid(a, b);
  const arm = (deg: number): ShapePath[] =>
    pair(add(m, turn(sub(a, m), deg)), add(m, turn(sub(b, m), deg)));
  return { paths: [...arm(-28), ...arm(28)], labels: [] };
};

/** Every generator, by the name a catalogue entry uses. */
export const SHAPES: Readonly<Record<string, ShapeMaker>> = {
  line,
  'target-line': targetLine,
  arrow,
  'axis-fixed': axisFixed,
  axis,
  area,
  round,
  block,
  bracket,
  clear,
  penetrate,
  'attack-by-fire': attackByFire,
  'support-by-fire': supportByFire,
  ambush,
  lanes,
  crossing,
  disrupt,
  hook,
  turn: turnShape,
  fix,
  follow,
  circuit,
  seize,
  security,
  fan,
  lane,
  roadblock,
};
