// The Training Area: an invented 10 x 7 km piece of ground, generated in code so the app needs no
// map tiles and no internet. It is a port of the prototype's terrain.js and gives the same ground
// for the same seed.
//
// Two coordinate systems are used here:
//
// - Area metres `[x, y]`: x grows east from the west edge, y grows SOUTH from the north edge, as in
//   SVG and in version 1 board files. The terrain is generated in these.
// - WGS84 `[lon, lat]`: the area is pinned to the Earth with its south-west corner at latitude 0,
//   longitude 0. That spot is open ocean, so nothing real is there, and being on the equator means
//   Web Mercator draws the area with no visible distortion (under one part in a million).
//
// The grid is fictional: eastings 40 to 50, northings 30 to 37, in kilometres.

import { spline, svgPath } from '../geo/curves.js';
import { fromLocal, toLocal } from '../geo/local.js';
import type { Bounds, LonLat, Point } from '../geo/types.js';
import type { GeoJsonFeature, GeoJsonFeatureCollection } from '../export/geojson-types.js';
import { geoJsonRing } from '../export/geojson-types.js';

/** Size, grid and anchor of the Training Area. */
export const TRAINING_AREA = {
  /** Name shown to users. */
  name: 'Training Area 4',
  /** Width in metres, west to east. */
  width: 10000,
  /** Height in metres, north to south. */
  height: 7000,
  /** Full easting of the west edge, in metres. */
  eastingMin: 40000,
  /** Full northing of the south edge, in metres. */
  northingMin: 30000,
  /** Full northing of the north edge, in metres. */
  northingMax: 37000,
  /** WGS84 position of the south-west corner. */
  anchor: [0, 0] as Readonly<LonLat>,
  /** Seed for the random parts of the ground (wood shapes and buildings). */
  seed: 7,
} as const;

/** How many figures a grid reference has in total: 4 (1 km), 6 (100 m) or 8 (10 m). */
export type GridFigures = 4 | 6 | 8;

/** Converts area metres (x east, y south from the north-west corner) to a WGS84 position. */
export function trainingAreaToLonLat(xy: Readonly<Point>): LonLat {
  return fromLocal(TRAINING_AREA.anchor, [xy[0], TRAINING_AREA.height - xy[1]]);
}

/** Converts a WGS84 position to area metres (x east, y south from the north-west corner). */
export function lonLatToTrainingArea(p: Readonly<LonLat>): Point {
  const [east, north] = toLocal(TRAINING_AREA.anchor, p);
  return [east, TRAINING_AREA.height - north];
}

/** The Training Area as `[west, south, east, north]` in degrees. */
export function trainingAreaBounds(): Bounds {
  const [west, south] = trainingAreaToLonLat([0, TRAINING_AREA.height]);
  const [east, north] = trainingAreaToLonLat([TRAINING_AREA.width, 0]);
  return [west, south, east, north];
}

/** True when a position lies on the Training Area. */
export function inTrainingArea(p: Readonly<LonLat>): boolean {
  const [x, y] = lonLatToTrainingArea(p);
  return x >= 0 && x <= TRAINING_AREA.width && y >= 0 && y <= TRAINING_AREA.height;
}

/**
 * Grid reference of a point given in area metres, for example `4521 3337`.
 * `figures` is the total number of digits: 8 gives 10 m squares, 6 gives 100 m, 4 gives 1 km.
 */
export function trainingAreaGridRefXY(x: number, y: number, figures: GridFigures = 8): string {
  const e = Math.round(TRAINING_AREA.eastingMin + x);
  const n = Math.round(TRAINING_AREA.northingMax - y);
  const d = figures / 2;
  const div = 10 ** (5 - d);
  const f = (v: number): string => String(Math.floor(v / div) % 10 ** d).padStart(d, '0');
  return `${f(e)} ${f(n)}`;
}

/**
 * Reads a 4, 6 or 8 figure grid reference (spaces optional) and returns the centre of that grid
 * square in area metres, or null when it is not a grid reference or lies off the area.
 */
export function trainingAreaXYFromGridRef(ref: string): Point | null {
  const m = String(ref)
    .replace(/\s+/g, '')
    .match(/^(\d{4}|\d{6}|\d{8})$/);
  if (!m) return null;
  const digits = m[1]!;
  const d = digits.length / 2;
  const div = 10 ** (5 - d);
  const e = Number(digits.slice(0, d)) * div + div / 2;
  const n = Number(digits.slice(d)) * div + div / 2;
  const x = e - TRAINING_AREA.eastingMin;
  const y = TRAINING_AREA.northingMax - n;
  return x >= 0 && x <= TRAINING_AREA.width && y >= 0 && y <= TRAINING_AREA.height ? [x, y] : null;
}

/** Grid reference of a WGS84 position on the Training Area, for example `4521 3337`. */
export function trainingAreaGridRef(p: Readonly<LonLat>, figures: GridFigures = 8): string {
  const [x, y] = lonLatToTrainingArea(p);
  return trainingAreaGridRefXY(x, y, figures);
}

/**
 * Reads a 4, 6 or 8 figure grid reference and returns the WGS84 position of the centre of that
 * grid square, or null when it is not a grid reference or lies off the area.
 */
export function trainingAreaFromGridRef(ref: string): LonLat | null {
  const xy = trainingAreaXYFromGridRef(ref);
  return xy ? trainingAreaToLonLat(xy) : null;
}

/** Road classes, from widest to narrowest. */
export type RoadClass = 'main' | 'minor' | 'track';

/** What a map label names, which sets how it is drawn. */
export type TerrainLabelKind = 'town' | 'farm' | 'hill' | 'spot' | 'water';

/** One contour level: loose line segments at a height, from marching squares. */
export interface TerrainContour {
  /** Height above the datum in metres. */
  level: number;
  /** True for index contours (every 50 m), which are drawn heavier. */
  index: boolean;
  /** Line segments, each a pair of points in area metres. They are not joined into long lines. */
  segments: [Point, Point][];
}

/** A road or track centre line. */
export interface TerrainRoad {
  /** Road class. */
  class: RoadClass;
  /** Smoothed centre line in area metres. */
  line: Point[];
}

/** A text label on the map. */
export interface TerrainLabel {
  /** Position in area metres. */
  x: number;
  /** Position in area metres. */
  y: number;
  /** The words to show. Spot heights are numbers as text. */
  text: string;
  /** What the label names. */
  kind: TerrainLabelKind;
  /** Rotation in degrees clockwise, when the label follows a feature. */
  rot?: number;
}

/** A named place that search can find. */
export interface TerrainPlace {
  /** Place name. */
  name: string;
  /** Position in area metres. */
  x: number;
  /** Position in area metres. */
  y: number;
}

/** One grid line with the two-figure number printed at the map edge. */
export interface TerrainGridLine {
  /** Position of the line in area metres: x for eastings, y for northings. */
  at: number;
  /** The two-figure grid number, for example `45`. */
  label: string;
}

/**
 * The ground of the Training Area in a form any renderer can draw. All geometry is in area metres
 * (x east, y south); use {@link trainingAreaToLonLat} or {@link trainingAreaGeoJSON} for WGS84.
 */
export interface TrainingAreaTerrain {
  /** Woodland outlines, each a closed ring (the last point joins the first). */
  woods: Point[][];
  /** Contours every 10 m from 40 m to 220 m. */
  contours: TerrainContour[];
  /** The Millpond outline, a closed ring. */
  pond: Point[];
  /** Centre line of the River Wend. It runs a little past the west and east edges. */
  river: Point[];
  /** Roads and tracks, in the order they were defined. */
  roads: TerrainRoad[];
  /** Building footprints, each a closed four-corner ring. */
  buildings: Point[][];
  /** Labels for towns, farms, hills, spot heights and water. */
  labels: TerrainLabel[];
  /** Named places for search. */
  places: TerrainPlace[];
  /** Grid lines every kilometre, with their edge numbers. */
  grid: { eastings: TerrainGridLine[]; northings: TerrainGridLine[] };
  /** Height of the ground in metres at a point given in area metres. */
  height(x: number, y: number): number;
}

interface Hill {
  x: number;
  y: number;
  a: number;
  sx: number;
  sy: number;
  r: number;
  name?: string;
}
interface Village {
  name: string;
  x: number;
  y: number;
  n: number;
}

const RIVER: Point[] = [
  [-200, 3900],
  [1200, 3750],
  [2400, 3500],
  [3400, 3700],
  [4300, 4000],
  [5300, 3420],
  [6200, 3700],
  [7100, 4150],
  [8000, 4100],
  [9000, 3700],
  [10200, 3800],
];
const ROADS: { k: RoadClass; pts: Point[] }[] = [
  {
    k: 'main',
    pts: [
      [-100, 4850],
      [900, 4700],
      [1600, 4600],
      [2500, 4500],
      [3300, 4300],
      [4400, 3700],
      [5300, 3300],
      [6200, 3250],
      [7000, 3150],
      [7900, 2900],
      [8700, 2800],
      [10100, 2450],
    ],
  },
  {
    k: 'minor',
    pts: [
      [5300, 3300],
      [4700, 2800],
      [3900, 2300],
      [3500, 1500],
      [3400, 800],
      [3650, -100],
    ],
  },
  {
    k: 'minor',
    pts: [
      [1600, 4600],
      [1700, 5400],
      [1450, 6200],
      [1550, 7100],
    ],
  },
  {
    k: 'minor',
    pts: [
      [8700, 2800],
      [8900, 3700],
      [8500, 4800],
      [8800, 6000],
      [8700, 7100],
    ],
  },
  {
    k: 'minor',
    pts: [
      [1600, 4600],
      [1400, 3600],
      [1700, 2700],
      [1300, 1700],
      [1600, 600],
      [1400, -100],
    ],
  },
  {
    k: 'track',
    pts: [
      [5300, 3300],
      [5900, 2900],
      [6500, 2450],
      [7200, 2100],
      [7900, 1700],
    ],
  },
  {
    k: 'track',
    pts: [
      [2600, 5500],
      [3500, 5350],
      [4400, 5300],
      [5300, 5450],
      [6200, 5800],
    ],
  },
  {
    k: 'track',
    pts: [
      [3900, 2300],
      [3000, 1900],
      [2400, 1400],
    ],
  },
];
const HILLS: Hill[] = [
  { x: 6800, y: 2400, a: 125, sx: 1500, sy: 950, r: 0.5, name: 'Hartley Down' },
  { x: 2500, y: 1500, a: 85, sx: 1100, sy: 850, r: -0.3, name: 'Crow Hill' },
  { x: 8400, y: 5700, a: 95, sx: 1300, sy: 800, r: 0.2, name: 'Beacon Knap' },
  { x: 4300, y: 5450, a: 70, sx: 2300, sy: 520, r: -0.12, name: 'Long Ridge' },
  { x: 900, y: 6000, a: 45, sx: 700, sy: 650, r: 0 },
  { x: 9300, y: 1100, a: 60, sx: 900, sy: 700, r: 0.8 },
];
const VILLAGES: Village[] = [
  { name: 'Ashcombe', x: 1600, y: 4600, n: 26 },
  { name: 'Millbrook', x: 5300, y: 3300, n: 22 },
  { name: 'Fenwick', x: 8700, y: 2800, n: 18 },
  { name: 'Kestrel Farm', x: 3900, y: 2300, n: 5 },
];
const WOODS: [x: number, y: number, r: number][] = [
  [3300, 3000, 420],
  [4800, 1600, 600],
  [7600, 4600, 520],
  [1000, 3000, 380],
  [5900, 5900, 650],
  [2200, 6300, 400],
  [9100, 3700, 330],
  [3600, 6450, 300],
  [6200, 950, 450],
  [500, 1300, 320],
  [7500, 6500, 380],
  [6000, 4500, 260],
];

/** Small seeded random number generator (mulberry32), so the ground is the same on every run. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blob(cx: number, cy: number, r: number, rand: () => number, wob = 0.22): Point[] {
  const a = rand() * 6;
  const b = rand() * 6;
  const c = rand() * 6;
  const pts: Point[] = [];
  for (let i = 0; i < 14; i++) {
    const t = (i / 14) * Math.PI * 2;
    const k =
      1 +
      wob * Math.sin(2 * t + a) +
      wob * 0.6 * Math.sin(3 * t + b) +
      wob * 0.4 * Math.sin(5 * t + c);
    pts.push([cx + Math.cos(t) * r * k, cy + Math.sin(t) * r * k * 0.8]);
  }
  return spline(pts, true, 4);
}

/**
 * Generates the Training Area from scratch. The result depends only on the constants in this
 * file, so every call returns the same ground. Prefer {@link trainingAreaTerrain}, which builds it
 * once and reuses it.
 */
export function buildTrainingArea(): TrainingAreaTerrain {
  const W = TRAINING_AREA.width;
  const Ht = TRAINING_AREA.height;
  const rand = rng(TRAINING_AREA.seed);
  const river = spline(RIVER, false, 10);
  const segDist = (x: number, y: number, a: Point, b: Point): number => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = dx * dx + dy * dy;
    let t = l ? ((x - a[0]) * dx + (y - a[1]) * dy) / l : 0;
    t = Math.max(0, Math.min(1, t));
    const px = a[0] + t * dx - x;
    const py = a[1] + t * dy - y;
    return px * px + py * py;
  };
  const coarse = spline(RIVER, false, 2);
  const height = (x: number, y: number): number => {
    let h =
      55 +
      6 * Math.sin(x / 430 + 1.3) * Math.cos(y / 370 - 0.7) +
      4 * Math.sin((x + y) / 260) +
      3 * Math.cos((x - 2 * y) / 610);
    for (const hill of HILLS) {
      const c = Math.cos(hill.r);
      const s = Math.sin(hill.r);
      const u = (x - hill.x) * c + (y - hill.y) * s;
      const v = -(x - hill.x) * s + (y - hill.y) * c;
      h +=
        hill.a * Math.exp(-((u * u) / (2 * hill.sx * hill.sx) + (v * v) / (2 * hill.sy * hill.sy)));
    }
    let d = Infinity;
    for (let i = 1; i < coarse.length; i++) {
      d = Math.min(d, segDist(x, y, coarse[i - 1]!, coarse[i]!));
    }
    return h - 30 * Math.exp(-d / (2 * 450 * 450));
  };

  // Contours by marching squares on a 50 m lattice. Heights are held as 32-bit floats, as in the
  // prototype, so the contour lines land in exactly the same places.
  const C = 50;
  const nx = W / C + 1;
  const ny = Ht / C + 1;
  const lattice = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) lattice[j * nx + i] = height(i * C, j * C);
  }
  const contour = (lev: number): [Point, Point][] => {
    const segments: [Point, Point][] = [];
    const ip = (a: number, b: number): number => (lev - a) / (b - a);
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = lattice[j * nx + i]!;
        const b = lattice[j * nx + i + 1]!;
        const c = lattice[(j + 1) * nx + i + 1]!;
        const e = lattice[(j + 1) * nx + i]!;
        const k =
          Number(a > lev) |
          (Number(b > lev) << 1) |
          (Number(c > lev) << 2) |
          (Number(e > lev) << 3);
        if (k === 0 || k === 15) continue;
        const x = i * C;
        const y = j * C;
        const T: Point = [x + ip(a, b) * C, y];
        const R: Point = [x + C, y + ip(b, c) * C];
        const B: Point = [x + ip(e, c) * C, y + C];
        const L: Point = [x, y + ip(a, e) * C];
        const cases: Record<number, Point[]> = {
          1: [L, T],
          2: [T, R],
          3: [L, R],
          4: [R, B],
          5: [L, T, R, B],
          6: [T, B],
          7: [L, B],
          8: [B, L],
          9: [B, T],
          10: [T, R, B, L],
          11: [B, R],
          12: [R, L],
          13: [R, T],
          14: [T, L],
        };
        const S = cases[k]!;
        for (let q = 0; q < S.length; q += 2) segments.push([S[q]!, S[q + 1]!]);
      }
    }
    return segments;
  };
  const contours: TerrainContour[] = [];
  for (let lev = 40; lev <= 220; lev += 10) {
    contours.push({ level: lev, index: lev % 50 === 0, segments: contour(lev) });
  }

  // The order of the random draws matters: woods, then the pond, then the buildings.
  const woods = WOODS.map((w) => blob(w[0], w[1], w[2], rand));
  const pond = blob(1450, 2650, 230, rand, 0.15);
  const roads: TerrainRoad[] = ROADS.map((r) => ({ class: r.k, line: spline(r.pts, false, 8) }));

  // Buildings along the roads near each village.
  const allRoad = roads
    .filter((r) => r.class !== 'track')
    .flatMap((r) =>
      r.line.map((p, i, a) => ({
        p,
        q: a[Math.min(i + 1, a.length - 1)]!,
        o: a[Math.max(i - 1, 0)]!,
      })),
    );
  const buildings: Point[][] = [];
  for (const v of VILLAGES) {
    const reach = v.n > 10 ? 420 : 160;
    const near = allRoad.filter((s) => Math.hypot(s.p[0] - v.x, s.p[1] - v.y) < reach);
    for (let i = 0; i < v.n && near.length; i++) {
      const s0 = near[Math.floor(rand() * near.length)]!;
      const dx = s0.q[0] - s0.o[0];
      const dy = s0.q[1] - s0.o[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const side = rand() < 0.5 ? -1 : 1;
      const off = 32 + rand() * 46;
      const along = (rand() - 0.5) * 60;
      const cx = s0.p[0] + ux * along - uy * off * side;
      const cy = s0.p[1] + uy * along + ux * off * side;
      const w = 16 + rand() * 14;
      const h = 10 + rand() * 6;
      const corners: Point[] = [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ];
      buildings.push(corners.map(([a, b]) => [cx + a * ux - b * uy, cy + a * uy + b * ux]));
    }
  }

  const labels: TerrainLabel[] = [];
  for (const v of VILLAGES) {
    const big = v.n > 10;
    labels.push({ x: v.x, y: v.y - (big ? 260 : 120), text: v.name, kind: big ? 'town' : 'farm' });
  }
  for (const h of HILLS) {
    if (!h.name) continue;
    labels.push({ x: h.x, y: h.y + 170, text: h.name, kind: 'hill' });
    labels.push({ x: h.x, y: h.y, text: String(Math.round(height(h.x, h.y))), kind: 'spot' });
  }
  labels.push({ x: 7300, y: 4330, text: 'River Wend', kind: 'water', rot: 3 });
  labels.push({ x: 1450, y: 2350, text: 'Millpond', kind: 'water' });

  const places: TerrainPlace[] = [
    ...VILLAGES.map((v) => ({ name: v.name, x: v.x, y: v.y })),
    ...HILLS.flatMap((h) => (h.name ? [{ name: h.name, x: h.x, y: h.y }] : [])),
    { name: 'Millbrook bridge', x: 5300, y: 3420 },
    { name: 'Millpond', x: 1450, y: 2650 },
  ];

  const two = (metres: number): string => String((metres / 1000) % 100).padStart(2, '0');
  const eastings: TerrainGridLine[] = [];
  for (let x = 0; x <= W; x += 1000) {
    eastings.push({ at: x, label: two(TRAINING_AREA.eastingMin + x) });
  }
  const northings: TerrainGridLine[] = [];
  for (let y = 0; y <= Ht; y += 1000) {
    northings.push({ at: y, label: two(TRAINING_AREA.northingMax - y) });
  }

  return {
    woods,
    contours,
    pond,
    river,
    roads,
    buildings,
    labels,
    places,
    grid: { eastings, northings },
    height,
  };
}

let cached: TrainingAreaTerrain | undefined;

/** The Training Area ground, built on first use and shared after that. Treat it as read-only. */
export function trainingAreaTerrain(): TrainingAreaTerrain {
  cached ??= buildTrainingArea();
  return cached;
}

/** Height of the ground in metres at a WGS84 position on the Training Area. */
export function trainingAreaHeight(p: Readonly<LonLat>): number {
  const [x, y] = lonLatToTrainingArea(p);
  return trainingAreaTerrain().height(x, y);
}

/**
 * The Training Area ground as one SVG fragment in area metres (so use a `viewBox` of
 * `0 0 10000 7000` or part of it). It is the same drawing as the prototype's, colours included.
 * Labels and grid lines are not part of it: draw those from the terrain data so they can keep a
 * constant size on screen.
 */
export function trainingAreaSvg(terrain: TrainingAreaTerrain = trainingAreaTerrain()): string {
  const W = TRAINING_AREA.width;
  const Ht = TRAINING_AREA.height;
  const NS = 'vector-effect="non-scaling-stroke"';
  const segs = (index: boolean): string => {
    let d = '';
    for (const c of terrain.contours) {
      if (c.index !== index) continue;
      for (const [a, b] of c.segments) {
        d += `M${a[0].toFixed(0)} ${a[1].toFixed(0)}L${b[0].toFixed(0)} ${b[1].toFixed(0)}`;
      }
    }
    return d;
  };
  const ofClass = (k: RoadClass): TerrainRoad[] => terrain.roads.filter((r) => r.class === k);
  let s = `<rect x="-2000" y="-2000" width="${W + 4000}" height="${Ht + 4000}" fill="#eceef1"/>`;
  s += `<rect width="${W}" height="${Ht}" fill="#f7f8f7"/>`;
  s += `<g fill="#e2ede0">${terrain.woods.map((w) => `<path d="${svgPath(w, true)}"/>`).join('')}</g>`;
  s += `<path d="${segs(false)}" fill="none" stroke="#d9dbe0" stroke-width="0.8" ${NS}/>`;
  s += `<path d="${segs(true)}" fill="none" stroke="#c4c7ce" stroke-width="1.2" ${NS}/>`;
  s += `<path d="${svgPath(terrain.pond, true)}" fill="#d6e6f4" stroke="#a9c8e6" stroke-width="1" ${NS}/>`;
  s += `<path d="${svgPath(terrain.river)}" fill="none" stroke="#a9c8e6" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" ${NS}/>`;
  for (const r of ofClass('track')) {
    s += `<path d="${svgPath(r.line)}" fill="none" stroke="#a7aab2" stroke-width="1.2" stroke-dasharray="5 4" ${NS}/>`;
  }
  for (const k of ['minor', 'main'] as const) {
    const w = k === 'main' ? [4.6, 2.8] : [3.2, 1.8];
    for (const r of ofClass(k)) {
      s += `<path d="${svgPath(r.line)}" fill="none" stroke="#a0a3ac" stroke-width="${w[0]}" stroke-linecap="round" stroke-linejoin="round" ${NS}/>`;
    }
    for (const r of ofClass(k)) {
      s += `<path d="${svgPath(r.line)}" fill="none" stroke="#ffffff" stroke-width="${w[1]}" stroke-linecap="round" stroke-linejoin="round" ${NS}/>`;
    }
  }
  s += `<path d="${terrain.buildings.map((b) => svgPath(b, true)).join('')}" fill="#9fa3ad"/>`;
  return s;
}

/**
 * The Training Area ground as GeoJSON in WGS84, ready for MapLibre or any GIS tool. Every feature
 * has a `layer` property: `area`, `wood`, `contour` (with `elevation` and `index`), `water`,
 * `river`, `road` (with `class`), `building`, `grid` (with `axis` and `label`) or `label`
 * (with `text`, `kind` and optional `rot`).
 */
export function trainingAreaGeoJSON(
  terrain: TrainingAreaTerrain = trainingAreaTerrain(),
): GeoJsonFeatureCollection {
  const W = TRAINING_AREA.width;
  const Ht = TRAINING_AREA.height;
  const ll = (p: Readonly<Point>): number[] => {
    const [lon, lat] = trainingAreaToLonLat(p);
    return [round7(lon), round7(lat)];
  };
  const line = (pts: readonly Readonly<Point>[]): number[][] => pts.map(ll);
  const ring = (pts: readonly Readonly<Point>[]): number[][] => geoJsonRing(line(pts));
  const features: GeoJsonFeature[] = [];
  const add = (
    layer: string,
    geometry: GeoJsonFeature['geometry'],
    properties: Record<string, unknown> = {},
  ): void => {
    features.push({ type: 'Feature', geometry, properties: { layer, ...properties } });
  };

  add(
    'area',
    {
      type: 'Polygon',
      coordinates: [
        ring([
          [0, 0],
          [W, 0],
          [W, Ht],
          [0, Ht],
        ]),
      ],
    },
    { name: TRAINING_AREA.name },
  );
  for (const w of terrain.woods) add('wood', { type: 'Polygon', coordinates: [ring(w)] });
  for (const c of terrain.contours) {
    if (!c.segments.length) continue;
    add(
      'contour',
      { type: 'MultiLineString', coordinates: c.segments.map((s) => line(s)) },
      { elevation: c.level, index: c.index },
    );
  }
  add('water', { type: 'Polygon', coordinates: [ring(terrain.pond)] }, { name: 'Millpond' });
  add('river', { type: 'LineString', coordinates: line(terrain.river) }, { name: 'River Wend' });
  for (const r of terrain.roads) {
    add('road', { type: 'LineString', coordinates: line(r.line) }, { class: r.class });
  }
  for (const b of terrain.buildings) add('building', { type: 'Polygon', coordinates: [ring(b)] });
  for (const g of terrain.grid.eastings) {
    add(
      'grid',
      {
        type: 'LineString',
        coordinates: line([
          [g.at, 0],
          [g.at, Ht],
        ]),
      },
      { axis: 'easting', label: g.label },
    );
  }
  for (const g of terrain.grid.northings) {
    add(
      'grid',
      {
        type: 'LineString',
        coordinates: line([
          [0, g.at],
          [W, g.at],
        ]),
      },
      { axis: 'northing', label: g.label },
    );
  }
  for (const l of terrain.labels) {
    add(
      'label',
      { type: 'Point', coordinates: ll([l.x, l.y]) },
      { text: l.text, kind: l.kind, ...(l.rot === undefined ? {} : { rot: l.rot }) },
    );
  }
  return { type: 'FeatureCollection', name: TRAINING_AREA.name, features };
}

function round7(v: number): number {
  return Math.round(v * 1e7) / 1e7 + 0;
}
