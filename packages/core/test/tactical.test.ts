import { describe, expect, it } from 'vitest';
import type { GeneratedGraphic, LonLat, Point } from '../src/index.js';
import {
  DRAW_RULES,
  SHAPES,
  TACTICAL_GRAPHICS,
  TACTICAL_GROUPS,
  boardToGeoJSON,
  derivePoints,
  distance,
  enoughClicks,
  generateGraphic,
  graphicLabel,
  graphicPlanned,
  graphicSide,
  graphicSidc,
  graphicSymbol,
  graphicType,
  graphicTypes,
  isValidSidc,
  localPlane,
  seedBoard,
  settlePoints,
  tacticalGraphic,
  tacticalShape,
} from '../src/index.js';
import { FIXED } from './helpers.js';
import { ORIGINS, clicks, expectedPoints, sample } from './tactical-helpers.js';

const LEGACY = ['phase-line', 'start-line', 'boundary', 'axis', 'objective'] as const;
const every = TACTICAL_GRAPHICS.map((row) => [row.type, row] as const);
const drawn = every.filter(([, row]) => row.rule !== 'point');

/** Every position of a generated graphic. */
function positions(g: GeneratedGraphic): LonLat[] {
  return [...g.paths.flatMap((p) => p.pts), ...g.labels.map((l) => l.at)];
}

describe('the catalogue', () => {
  it('holds a good number of graphics, each with a unique stable id', () => {
    expect(TACTICAL_GRAPHICS.length).toBeGreaterThanOrEqual(100);
    const ids = TACTICAL_GRAPHICS.map((row) => row.type);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
  });

  it('gives every graphic a name, an explanation, a group and a draw rule', () => {
    const groups = new Set(TACTICAL_GROUPS.map((g) => g.id));
    for (const row of TACTICAL_GRAPHICS) {
      expect(row.name.trim(), row.type).not.toBe('');
      expect(row.description.length, row.type).toBeGreaterThan(30);
      expect(row.description.trim().endsWith('.'), row.type).toBe(true);
      expect(groups.has(row.group), row.type).toBe(true);
      expect(DRAW_RULES[row.rule], row.type).toBeDefined();
    }
    // Every group has something in it.
    for (const group of groups) {
      expect(TACTICAL_GRAPHICS.some((row) => row.group === group)).toBe(true);
    }
  });

  it('maps every type to a 2525D and a 2525E code, six digits each', () => {
    for (const row of TACTICAL_GRAPHICS) {
      if (row.rule === 'ring' || row.rule === 'sector') {
        // Range rings and arcs are our own: the standards have no code for them.
        expect(row.d, row.type).toBe('');
        expect(row.e, row.type).toBe('');
        expect(graphicSidc(row.type), row.type).toBeNull();
        continue;
      }
      expect(row.d, row.type).toMatch(/^[1-3]\d{5}$/);
      expect(row.e, row.type).toMatch(/^[1-3]\d{5}$/);
      expect(typeof row.eChecked, row.type).toBe('boolean');
    }
  });

  it('uses each code for one type only, bar the legacy axis', () => {
    const byCode = new Map<string, string[]>();
    for (const row of TACTICAL_GRAPHICS) {
      if (row.d) byCode.set(row.d, [...(byCode.get(row.d) ?? []), row.type]);
    }
    const shared = [...byCode].filter(([, types]) => types.length > 1);
    // The axis of the first boards is the supporting attack axis under its old id.
    expect(shared).toEqual([['151404', ['axis', 'axis-supporting']]]);
  });

  it('finds a type by its id and gives none for an unknown one', () => {
    expect(tacticalGraphic('task-block')?.name).toBe('Block');
    expect(tacticalGraphic('nope')).toBeUndefined();
  });

  it('registers every type with the board format', () => {
    const known = new Set(graphicTypes().map((t) => t.type));
    for (const row of TACTICAL_GRAPHICS) {
      expect(known.has(row.type), row.type).toBe(true);
      const def = graphicType(row.type)!;
      expect(def.name, row.type).toBe(row.name);
      expect(def.description, row.type).toBe(row.description);
    }
  });

  it('names a generator that exists for every drawn type', () => {
    for (const row of TACTICAL_GRAPHICS) {
      if (row.rule === 'point' || row.rule === 'ring' || row.rule === 'sector') {
        expect(row.shape, row.type).toBeUndefined();
      } else {
        expect(row.shape && SHAPES[row.shape], row.type).toBeTypeOf('function');
      }
    }
  });

  it('builds a full symbol code that says whose it is and whether it is planned', () => {
    expect(graphicSidc('phase-line')).toBe('10032500001403000000');
    expect(graphicSidc('phase-line', { side: 'hostile' })).toBe('10062500001403000000');
    expect(graphicSidc('phase-line', { status: 'planned' })).toBe('10032510001403000000');
    expect(graphicSidc('nope')).toBeNull();
    expect(graphicSide(undefined)).toBe('friendly');
    expect(graphicSide({ side: 'hostile' })).toBe('hostile');
    expect(graphicSide({ side: 'banana' })).toBe('friendly');
    expect(graphicPlanned({ status: 'planned' })).toBe(true);
    expect(graphicPlanned({})).toBe(false);
    for (const row of TACTICAL_GRAPHICS) {
      const sidc = graphicSidc(row.type);
      if (sidc) expect(sidc, row.type).toMatch(/^1003250000\d{6}0000$/);
    }
  });

  it('gives point symbols a code that draws', () => {
    const points = TACTICAL_GRAPHICS.filter((row) => row.rule === 'point');
    expect(points.length).toBeGreaterThanOrEqual(12);
    for (const row of points) {
      const subject = graphicSymbol({ type: row.type, name: '7' });
      expect(subject, row.type).not.toBeNull();
      expect(isValidSidc(subject!.sidc), row.type).toBe(true);
      // A symbol that does not show its name leaves it for the caller to write.
      expect(subject!.designation, row.type).toBe(row.named ? '' : '7');
    }
    expect(graphicSymbol({ type: 'phase-line', name: 'RED' })).toBeNull();
  });
});

describe('the five graphics of the first boards', () => {
  it('keep their ids, names, geometry classes and labels', () => {
    expect(LEGACY.map((type) => graphicType(type)?.name)).toEqual([
      'Phase line',
      'Start line',
      'Boundary',
      'Axis of advance',
      'Objective',
    ]);
    expect(LEGACY.map((type) => graphicType(type)?.geometry)).toEqual([
      'line',
      'line',
      'line',
      'line',
      'area',
    ]);
    expect(graphicLabel({ type: 'phase-line', name: 'RED' })).toBe('PL RED');
    expect(graphicLabel({ type: 'objective', name: 'FALCON' })).toBe('OBJ FALCON');
    expect(graphicLabel({ type: 'start-line', name: '' })).toBe('SL');
    expect(graphicLabel({ type: 'axis', name: 'KESTREL' })).toBe('KESTREL');
    // They come first among the registered types, in their old order.
    expect(
      graphicTypes()
        .slice(0, 5)
        .map((t) => t.type),
    ).toEqual([...LEGACY]);
  });

  it('are in the catalogue with their codes', () => {
    expect(LEGACY.map((type) => tacticalGraphic(type)?.d)).toEqual([
      '140300', // phase line
      '141000', // line of departure
      '110100', // boundary
      '151404', // axis of advance, supporting attack
      '151700', // objective
    ]);
  });

  it('generate from the sample board as they always did: through their own points', () => {
    const board = seedBoard(FIXED);
    const graphics = board.items.filter((item) => item.kind === 'graphic');
    expect(graphics.length).toBe(6);
    for (const item of graphics) {
      const g = item as Parameters<typeof generateGraphic>[0];
      const made = generateGraphic(g)!;
      expect(made, g.type).not.toBeNull();
      expect(made.paths.length, g.type).toBeGreaterThan(0);
      for (const p of positions(made)) {
        expect(Number.isFinite(p[0]) && Number.isFinite(p[1]), g.type).toBe(true);
      }
      if (g.type === 'axis') continue;
      // A line or an outline passes through every point the user placed.
      const line = made.paths[0]!;
      for (const control of g.pts) {
        const nearest = Math.min(...line.pts.map((q) => distance(control, q)));
        expect(nearest, g.type).toBeLessThan(1);
      }
      expect(line.closed, g.type).toBe(g.type === 'objective');
    }
  });
});

describe('draw rules', () => {
  it.each(every)('%s: the clicks make the right number of control points', (_type, row) => {
    const given = clicks(row);
    expect(enoughClicks(row, given.length)).toBe(true);
    expect(enoughClicks(row, DRAW_RULES[row.rule].clicks - 1)).toBe(false);
    const pts = derivePoints(row, given);
    expect(pts).toHaveLength(expectedPoints(row));
    for (const p of pts) expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
    // The clicked points are kept as they were clicked.
    const kept = row.rule === 'sector' || row.rule === 'fan' ? 2 : given.length;
    expect(pts.slice(0, kept)).toEqual(given.slice(0, kept));
    // Too few clicks: nothing is made up.
    expect(derivePoints(row, given.slice(0, 1))).toEqual(given.slice(0, 1));
  });

  it.each(every)('%s: settling points that have not moved leaves them alone', (_type, row) => {
    const pts = derivePoints(row, clicks(row));
    for (let i = 0; i < pts.length; i++) {
      const settled = settlePoints(row, pts, pts, i);
      expect(settled).toHaveLength(pts.length);
      settled.forEach((p, j) => {
        expect(Math.hypot(p[0] - pts[j]![0], p[1] - pts[j]![1])).toBeLessThan(1e-6);
      });
    }
  });

  it('keeps a depth point square to its bar when an end is dragged', () => {
    const row = tacticalGraphic('task-block')!;
    expect(row.rule).toBe('bar');
    const prev = derivePoints(row, [
      [0, 0],
      [100, 0],
    ]);
    const depth = Math.hypot(prev[2]![0] - 50, prev[2]![1]);
    const next = settlePoints(row, prev, [[0, 0], [0, 100], prev[2]!], 1);
    // The bar now runs down the page: the depth point is level with its middle, as far off.
    expect(next[2]![1]).toBeCloseTo(50, 6);
    expect(Math.abs(next[2]![0])).toBeCloseTo(depth, 6);
    // Dragging the depth point itself slides it along the square line only.
    const dragged = settlePoints(row, prev, [prev[0]!, prev[1]!, [80, -33]], 2);
    expect(dragged[2]![0]).toBeCloseTo(50, 6);
    expect(dragged[2]![1]).toBeCloseTo(-33, 6);
  });

  it('keeps the size of an axis head when its tip is dragged, and lets the head be resized', () => {
    const row = tacticalGraphic('axis-main')!;
    const prev = derivePoints(row, [
      [0, 0],
      [400, 0],
      [1000, 0],
    ]);
    expect(prev).toHaveLength(4);
    const width = prev[3]!;
    const back = 1000 - width[0];
    const side = Math.abs(width[1]);
    expect(back).toBeGreaterThan(50);
    expect(side).toBeGreaterThan(20);
    const next = settlePoints(row, prev, [prev[0]!, prev[1]!, [400, 600], width], 2);
    // The axis now ends heading down the page; the width point is as far back and as far out.
    expect(600 - next[3]![1]).toBeCloseTo(back, 6);
    expect(Math.abs(next[3]![0] - 400)).toBeCloseTo(side, 6);
    // Dragging the width point is taken as it is.
    const resized = settlePoints(row, prev, [prev[0]!, prev[1]!, prev[2]!, [700, 90]], 3);
    expect(resized[3]).toEqual([700, 90]);
    // Adding a point to the centre line keeps the head.
    const longer = settlePoints(row, prev, [prev[0]!, [200, 50], prev[1]!, prev[2]!, width], -1);
    expect(longer).toHaveLength(5);
    expect(1000 - longer[4]![0]).toBeCloseTo(back, 6);
  });
});

describe('generators', () => {
  describe.each(ORIGINS)('at %s', (_where, origin) => {
    it.each(drawn)('%s: makes sound geometry', (_type, row) => {
      const graphic = sample(row, origin);
      const made = generateGraphic(graphic)!;
      expect(made).not.toBeNull();
      expect(made.side).toBe('friendly');
      expect(made.planned).toBe(false);
      expect(made.paths.length).toBeGreaterThan(0);
      for (const path of made.paths) {
        // A closed path is a ring of three or more; an open one a line of two or more.
        expect(path.pts.length).toBeGreaterThanOrEqual(path.closed ? 3 : 2);
      }
      for (const p of positions(made)) {
        expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
        // Nothing flies off: the canned shapes are a kilometre or two across.
        expect(distance(origin, p)).toBeLessThan(6000);
      }
      for (const label of made.labels) {
        expect(label.text.trim()).not.toBe('');
        if (label.rot !== undefined) {
          expect(Number.isFinite(label.rot)).toBe(true);
          // Text is never upside down.
          expect(Math.abs(label.rot)).toBeLessThanOrEqual(180);
        }
        // A label belongs to its graphic: it is on or beside the lines, not somewhere else.
        const lines = made.paths.flatMap((p) => p.pts);
        const nearest = Math.min(...lines.map((q) => distance(label.at, q)));
        expect(nearest).toBeLessThan(1500);
      }
    });

    it.each(drawn)('%s: barely changes when a point moves a hair', (_type, row) => {
      const graphic = sample(row, origin);
      const made = generateGraphic(graphic)!;
      // About a millimetre on the ground.
      const nudged = generateGraphic({
        ...graphic,
        pts: graphic.pts.map((p, i): LonLat => [p[0] + 1e-8 * (i + 1), p[1] - 1e-8]),
      })!;
      expect(nudged.paths.length).toBe(made.paths.length);
      expect(nudged.labels.length).toBe(made.labels.length);
      made.paths.forEach((path, i) => {
        const other = nudged.paths[i]!;
        expect(other.closed).toBe(path.closed);
        expect(other.pts.length).toBe(path.pts.length);
        path.pts.forEach((p, j) => expect(distance(p, other.pts[j]!)).toBeLessThan(0.05));
      });
      made.labels.forEach((label, i) => {
        expect(nudged.labels[i]!.text).toBe(label.text);
        expect(distance(label.at, nudged.labels[i]!.at)).toBeLessThan(0.05);
      });
    });
  });

  it.each(drawn)('%s: is the same shape on the map at every latitude', (_type, row) => {
    if (row.rule === 'ring' || row.rule === 'sector') return; // geodesic: checked below
    // The same clicks on the map at each latitude give the same drawing on the map.
    const shapes = ORIGINS.map(([, origin]) => {
      const plane = localPlane(origin);
      const made = generateGraphic(sample(row, origin))!;
      return made.paths.map((path) => path.pts.map((p) => plane.to(p)));
    });
    const first = shapes[0]!;
    for (const other of shapes.slice(1)) {
      expect(other.length).toBe(first.length);
      first.forEach((path, i) => {
        expect(other[i]!.length).toBe(path.length);
        path.forEach((p: Point, j) => {
          const q = other[i]![j]!;
          // Within a hand's width over two kilometres.
          expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(0.25);
        });
      });
    }
  });

  it('draws at the size asked for: marks scale with metres per pixel, the shape does not', () => {
    const row = tacticalGraphic('final-protective-fire')!;
    const origin = ORIGINS[1]![1];
    const span = (g: GeneratedGraphic): number =>
      Math.max(...g.paths.flatMap((p) => p.pts).map((q) => distance(origin, q)));
    const fine = generateGraphic(sample(row, origin), { metresPerPixel: 1 })!;
    const coarse = generateGraphic(sample(row, origin), { metresPerPixel: 10 })!;
    expect(Math.abs(span(fine) - span(coarse))).toBeLessThan(400);
    expect(span(fine)).toBeGreaterThan(400);
  });

  it('puts a name on the map for the types that carry one', () => {
    const origin = ORIGINS[1]![1];
    for (const type of [
      'phase-line',
      'objective',
      'named-area-of-interest',
      'engagement-area',
      'boundary',
    ]) {
      const row = tacticalGraphic(type)!;
      const made = generateGraphic(sample(row, origin, 'OAK'))!;
      expect(
        made.labels.some((label) => label.text.includes('OAK')),
        type,
      ).toBe(true);
    }
    const nai = generateGraphic(sample(tacticalGraphic('named-area-of-interest')!, origin, '3'))!;
    expect(nai.labels.map((l) => l.text).join(' ')).toContain('NAI 3');
  });

  it('labels an area inside its outline', () => {
    const row = tacticalGraphic('objective')!;
    for (const [, origin] of ORIGINS) {
      const plane = localPlane(origin);
      const made = generateGraphic(sample(row, origin))!;
      const ring = made.paths[0]!.pts.map((p) => plane.to(p));
      const at = plane.to(made.labels[0]!.at);
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!;
        const b = ring[j]!;
        if (
          a[1] > at[1] !== b[1] > at[1] &&
          at[0] < ((b[0] - a[0]) * (at[1] - a[1])) / (b[1] - a[1]) + a[0]
        ) {
          inside = !inside;
        }
      }
      expect(inside).toBe(true);
    }
  });

  it('says whose a graphic is and whether it is planned', () => {
    const row = tacticalGraphic('task-block')!;
    const made = generateGraphic(
      sample(row, ORIGINS[1]![1], 'X', { side: 'hostile', status: 'planned' }),
    )!;
    expect(made.side).toBe('hostile');
    expect(made.planned).toBe(true);
  });

  it('gives a point symbol its code and no lines', () => {
    const row = tacticalGraphic('checkpoint')!;
    const made = generateGraphic(sample(row, ORIGINS[1]![1], '7'))!;
    expect(made.paths).toEqual([]);
    expect(made.sidc).toBe(graphicSidc('checkpoint'));
  });

  it('copes with a graphic that has no points, too few points, or all its points in one place', () => {
    for (const row of TACTICAL_GRAPHICS) {
      const at: LonLat = [-1.83, 51.18];
      for (const pts of [[], [at], [at, at], [at, at, at, at]]) {
        const made = generateGraphic({ type: row.type, name: 'X', pts });
        expect(made, row.type).not.toBeNull();
        for (const p of positions(made!)) {
          expect(Number.isFinite(p[0]) && Number.isFinite(p[1]), row.type).toBe(true);
        }
      }
    }
    expect(generateGraphic({ type: 'nope', name: '', pts: [[0, 0]] })).toBeNull();
    expect(tacticalShape({ type: 'nope', name: '' }, [[0, 0]])).toBeNull();
    expect(tacticalShape({ type: 'checkpoint', name: '' }, [[0, 0]])).toBeNull();
  });
});

describe('GeoJSON export of the catalogue', () => {
  const origin = ORIGINS[1]![1];
  let board = seedBoard(FIXED);
  board = {
    ...board,
    items: TACTICAL_GRAPHICS.map((row) => ({ ...sample(row, origin), talc: board.talcs[0]!.id })),
  };

  it('gives every catalogued graphic its codes', () => {
    const fc = boardToGeoJSON(board);
    expect(fc.features).toHaveLength(TACTICAL_GRAPHICS.length);
    for (const feature of fc.features) {
      const row = tacticalGraphic(feature.properties['type'] as string)!;
      expect(feature.properties['side']).toBe('friendly');
      expect(feature.properties['status']).toBe('present');
      if (row.d) {
        expect(feature.properties['symbolSet']).toBe('25');
        expect(feature.properties['entity2525D']).toBe(row.d);
        expect(feature.properties['entity2525E']).toBe(row.e);
        expect(feature.properties['sidc']).toBe(graphicSidc(row.type));
      } else expect(feature.properties['sidc']).toBeUndefined();
      // Without being asked for drawn geometry, the geometry is the points placed.
      expect(feature.properties['controlPoints']).toBeUndefined();
    }
  });

  it('exports the drawn shape when asked, keeping the control points', () => {
    const fc = boardToGeoJSON(board, { geometry: 'drawn', metresPerPixel: 4 });
    expect(fc.features).toHaveLength(TACTICAL_GRAPHICS.length);
    for (const feature of fc.features) {
      const row = tacticalGraphic(feature.properties['type'] as string)!;
      const control = feature.properties['controlPoints'] as number[][];
      expect(control, row.type).toHaveLength(expectedPoints(row));
      const flat = JSON.stringify(feature.geometry.coordinates);
      expect(flat.includes('null') || flat.includes('NaN'), row.type).toBe(false);
      if (row.rule === 'point') {
        expect(feature.geometry, row.type).toEqual({ type: 'Point', coordinates: control[0] });
        continue;
      }
      expect(['Polygon', 'MultiLineString'], row.type).toContain(feature.geometry.type);
      if (feature.geometry.type === 'Polygon') {
        const ring = feature.geometry.coordinates[0]!;
        expect(ring[0], row.type).toEqual(ring[ring.length - 1]);
        expect(ring.length, row.type).toBeGreaterThanOrEqual(4);
      }
    }
    const ring = fc.features.find((f) => f.properties['type'] === 'range-ring')!;
    expect(ring.geometry.type).toBe('MultiLineString');
    expect(ring.geometry.coordinates).toHaveLength(2);
    expect((ring.properties['labels'] as { text: string }[]).map((l) => l.text)).toEqual([
      'RED 800 m',
      'RED 1.60 km',
    ]);
    const objective = fc.features.find((f) => f.properties['type'] === 'objective')!;
    expect(objective.geometry.type).toBe('Polygon');
  });
});
