import { describe, expect, it } from 'vitest';
import type { Board, LonLat, Point } from '../src/index.js';
import {
  RING_KEYS,
  addGraphic,
  addInk,
  addLabel,
  checkBoard,
  destination,
  distance,
  duplicateItems,
  eraseStroke,
  findItem,
  generateGraphic,
  initialBearing,
  isLocked,
  limitText,
  normaliseBearing,
  parseBoard,
  pasteItems,
  positionAt,
  rangeCircle,
  reorderItems,
  replaceItem,
  ringRadii,
  sectorArc,
  sectorEdge,
  sectorOf,
  sectorOutline,
  sectorSweep,
  seedBoard,
  serialiseBoard,
  setLocked,
  shiftedItem,
  snapPoint,
  translateItems,
} from '../src/index.js';
import { FIXED, clone, graphic, unit } from './helpers.js';
import { ORIGINS } from './tactical-helpers.js';

/** The angle between two bearings, in degrees: 0 to 180. */
const turn = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** How far off a measured distance is from the one wanted, as a share of it. */
const off = (got: number, want: number): number => Math.abs(got - want) / want;

describe('range rings', () => {
  it('reads radii from props, smallest first, ignoring what is not a sensible distance', () => {
    expect(ringRadii({ r1: 2000, r2: 500, r3: 'x', r4: -3 })).toEqual([500, 2000]);
    expect(ringRadii({ r1: 0, r2: Number.NaN, r3: 3e7 })).toEqual([]);
    expect(ringRadii(undefined)).toEqual([]);
    expect(RING_KEYS).toHaveLength(4);
  });

  describe.each(ORIGINS)('at %s', (_where, centre) => {
    it.each([50, 300, 1000, 8000, 40000, 300000])(
      'a %d m ring is that far from its centre all the way round, to half a percent',
      (radius) => {
        const ring = rangeCircle(centre, radius);
        expect(ring).toHaveLength(96);
        for (const p of ring) expect(off(distance(centre, p), radius)).toBeLessThan(0.005);
        // Its points go clockwise from north, evenly.
        expect(turn(initialBearing(centre, ring[0]!), 0)).toBeLessThan(0.001);
        expect(turn(initialBearing(centre, ring[24]!), 90)).toBeLessThan(0.001);
        // The length round it is the circumference of a circle that size.
        let round = 0;
        ring.forEach((p, i) => {
          round += distance(p, ring[(i + 1) % ring.length]!);
        });
        expect(off(round, 2 * Math.PI * radius)).toBeLessThan(0.005);
      },
    );

    it('generates one closed ring and one label for each radius', () => {
      const made = generateGraphic({
        type: 'range-ring',
        name: 'MOR',
        pts: [centre],
        props: { r1: 1500, r2: 4000, r3: 800 },
      })!;
      expect(made.paths.map((p) => p.closed)).toEqual([true, true, true]);
      expect(made.labels.map((l) => l.text)).toEqual(['MOR 800 m', 'MOR 1.50 km', 'MOR 4.00 km']);
      [800, 1500, 4000].forEach((radius, i) => {
        // Each label sits on its own ring, due north of the centre.
        expect(off(distance(centre, made.labels[i]!.at), radius)).toBeLessThan(0.005);
        expect(made.labels[i]!.at[0]).toBeCloseTo(centre[0], 6);
        for (const p of made.paths[i]!.pts) {
          expect(off(distance(centre, p), radius)).toBeLessThan(0.005);
        }
      });
    });

    it('an arc keeps its ranges and its limits, within 0.5%', () => {
      const left = destination(centre, 320, 2400);
      const right = destination(centre, 50, 2400);
      const sector = sectorOf([centre, left, right], { min: 600 })!;
      expect(off(sector.max, 2400)).toBeLessThan(0.005);
      expect(sector.min).toBe(600);
      expect(turn(sector.left, 320)).toBeLessThan(0.01);
      expect(turn(sector.right, 50)).toBeLessThan(0.01);
      expect(sectorSweep(sector)).toBeCloseTo(90, 2);
      const far = sectorArc(centre, sector, sector.max);
      expect(far.length).toBeGreaterThanOrEqual(31);
      for (const p of far) {
        expect(off(distance(centre, p), 2400)).toBeLessThan(0.005);
        // Every point is between the limits, going clockwise from the left one.
        const round = normaliseBearing(initialBearing(centre, p) - 320);
        expect(round < 90.01 || round > 359.99).toBe(true);
      }
      expect(distance(far[0]!, left)).toBeLessThan(1);
      expect(distance(far[far.length - 1]!, right)).toBeLessThan(1);
      const outline = sectorOutline(centre, sector);
      // With a nearest range the outline is a band: no point at the centre.
      for (const p of outline) expect(distance(centre, p)).toBeGreaterThan(595);
      expect(outline).toHaveLength(far.length * 2);
      const wedge = sectorOutline(centre, { ...sector, min: 0 });
      expect(wedge[0]).toEqual([centre[0], centre[1]]);
      expect(sectorEdge({ type: 'range-sector', name: '', pts: [centre, left, right] })).toEqual(
        sectorArc(centre, { ...sector, min: 0 }, sector.max),
      );
    });

    it('generates an arc with its limits and ranges written on it', () => {
      const made = generateGraphic({
        type: 'range-sector',
        name: 'GPMG',
        pts: [centre, destination(centre, 30, 1800), destination(centre, 75, 1800)],
        props: { min: 200 },
      })!;
      expect(made.paths).toHaveLength(1);
      expect(made.paths[0]!.closed).toBe(true);
      const words = made.labels.map((l) => l.text);
      expect(words).toEqual(['030° 0533 mils', '075° 1333 mils', '1.80 km', '200 m', 'GPMG']);
      for (const label of made.labels) {
        if (label.rot !== undefined) expect(Math.abs(label.rot)).toBeLessThanOrEqual(90);
      }
    });
  });

  it('writes limits in degrees and mils', () => {
    expect(limitText(45)).toBe('045° 0800 mils');
    expect(limitText(0)).toBe('000° 0000 mils');
    expect(limitText(359.99)).toBe('000° 0000 mils');
    expect(limitText(-90)).toBe('270° 4800 mils');
    expect(limitText(180)).toBe('180° 3200 mils');
  });

  it('treats limits that meet as all round, and too few points as no arc', () => {
    expect(sectorSweep({ left: 10, right: 10 })).toBe(360);
    expect(sectorSweep({ left: 350, right: 20 })).toBeCloseTo(30, 9);
    expect(sectorOf([[0, 0]])).toBeNull();
    expect(
      sectorOf([
        [0, 0],
        [0, 0],
        [0, 0],
      ]),
    ).toBeNull();
    // A nearest range beyond the furthest is ignored.
    const c: LonLat = [0, 0];
    expect(sectorOf([c, destination(c, 0, 500), destination(c, 90, 500)], { min: 900 })!.min).toBe(
      0,
    );
  });
});

describe('snapping', () => {
  const square: Point[] = [
    [100, 100],
    [200, 100],
    [200, 200],
  ];
  const targets = [{ points: square, lines: [square] }];

  it('pulls a point on to a nearby corner', () => {
    expect(snapPoint([196, 104], targets, 10)).toEqual({
      point: [200, 100],
      kind: 'point',
      distance: Math.hypot(4, 4),
    });
  });

  it('pulls a point on to a nearby line when no corner is in reach', () => {
    const hit = snapPoint([150, 106], targets, 10)!;
    expect(hit.kind).toBe('line');
    expect(hit.point).toEqual([150, 100]);
    expect(hit.distance).toBeCloseTo(6, 9);
  });

  it('prefers a corner to a line that is nearer', () => {
    // 3 px from the line, 8 px from the corner: the corner still wins.
    const hit = snapPoint([192.6, 103], targets, 10)!;
    expect(hit.kind).toBe('point');
    expect(hit.point).toEqual([200, 100]);
  });

  it('takes the nearest of several, and nothing when out of reach', () => {
    const more = [...targets, { points: [[197, 105] as Point] }];
    expect(snapPoint([196, 104], more, 10)!.point).toEqual([197, 105]);
    expect(snapPoint([150, 150], targets, 10)).toBeNull();
    expect(snapPoint([150, 106], targets, 5)).toBeNull();
    expect(snapPoint([150, 106], [], 50)).toBeNull();
    // Points only: no lines to land on.
    expect(snapPoint([150, 104], [{ points: square }], 10)).toBeNull();
  });

  it('does not change what it is given', () => {
    const before = clone(targets);
    snapPoint([196, 104], targets, 10);
    expect(targets).toEqual(before);
  });
});

describe('editing several items at once', () => {
  let board: Board = seedBoard(FIXED);
  board = addLabel(board, { id: 'l1', text: 'Dead ground', at: [0.03, 0.04] });
  board = addInk(board, {
    id: 'k1',
    pts: [
      [0.01, 0.01],
      [0.02, 0.02],
      [0.03, 0.01],
    ],
    pressure: [0.2, 0.8, 0.4],
  });
  const ids = ['s8', 's4', 'l1', 'k1'];

  it('moves units, graphics, labels and ink together, and nothing else', () => {
    const before = clone(board);
    const next = translateItems(board, ids, 0.001, -0.002, 'p0');
    expect(board).toEqual(before);
    const was = positionAt(board, unit(board, 's8'), 'p0')!;
    const now = positionAt(next, unit(next, 's8'), 'p0')!;
    expect(now[0] - was[0]).toBeCloseTo(0.001, 9);
    expect(now[1] - was[1]).toBeCloseTo(-0.002, 9);
    graphic(next, 's4').pts.forEach((p, i) => {
      expect(p[0] - graphic(board, 's4').pts[i]![0]).toBeCloseTo(0.001, 9);
      expect(p[1] - graphic(board, 's4').pts[i]![1]).toBeCloseTo(-0.002, 9);
    });
    const label = findItem(next, 'l1') as { at: LonLat };
    expect(label.at[0]).toBeCloseTo(0.031, 9);
    expect(label.at[1]).toBeCloseTo(0.038, 9);
    const ink = findItem(next, 'k1') as { pts: LonLat[]; pressure: number[] };
    expect(ink.pts[1]![0]).toBeCloseTo(0.021, 9);
    expect(ink.pressure).toEqual([0.2, 0.8, 0.4]);
    // Everything else is the very same object.
    for (const item of board.items) {
      if (!ids.includes(item.id)) expect(findItem(next, item.id)).toBe(item);
    }
    expect(translateItems(board, [], 1, 1)).toBe(board);
    expect(translateItems(board, ['nope'], 1, 1)).toBe(board);
  });

  it('shifts every position an item holds by metres', () => {
    const moved = shiftedItem(unit(board, 's8'), 500, 0);
    for (const [phase, p] of Object.entries(unit(board, 's8').pos)) {
      const q = (moved as { pos: Record<string, LonLat | null> }).pos[phase];
      if (!p) expect(q).toBeNull();
      else expect(distance(p, q!)).toBeCloseTo(500, 0);
    }
    const g = shiftedItem(graphic(board, 's4'), 0, 300) as { pts: LonLat[] };
    g.pts.forEach((p, i) => {
      expect(distance(p, graphic(board, 's4').pts[i]!)).toBeCloseTo(300, 0);
      expect(p[1]).toBeGreaterThan(graphic(board, 's4').pts[i]![1]);
    });
    const odd = { id: 'x', kind: 'future', talc: 't1' };
    expect(shiftedItem(odd, 10, 10)).toBe(odd);
  });

  it('duplicates a group: new ids, same order, set to one side, on top', () => {
    const result = duplicateItems(board, ids, { ids: ['a', 'b', 'c', 'd'] });
    expect(result.ids).toEqual(['a', 'b', 'c', 'd']);
    expect(result.board.items).toHaveLength(board.items.length + 4);
    expect(result.board.items.slice(-4).map((item) => item.id)).toEqual(['a', 'b', 'c', 'd']);
    // Board order, not the order asked for.
    const order = board.items.filter((item) => ids.includes(item.id)).map((item) => item.kind);
    expect(result.board.items.slice(-4).map((item) => item.kind)).toEqual(order);
    const copy = result.board.items.slice(-4).find((item) => item.kind === 'label')! as {
      at: LonLat;
    };
    expect(distance([0.03, 0.04], copy.at)).toBeCloseTo(Math.hypot(260, 160), 0);
    expect(checkBoard(result.board)).toEqual([]);
    expect(parseBoard(JSON.parse(serialiseBoard(result.board)))).toEqual(result.board);
    expect(duplicateItems(board, ['nope']).board).toBe(board);
  });

  it('pastes items from another board on to the active talc, never reusing an id', () => {
    const foreign = [
      { ...graphic(board, 's4'), talc: 'not-here', locked: true },
      { ...unit(board, 's8') },
    ];
    const result = pasteItems(board, foreign, { ids: ['s4', 'fresh'], east: 0, north: 0 });
    expect(result.ids).toHaveLength(2);
    expect(result.ids[0]).not.toBe('s4');
    expect(result.ids[1]).toBe('fresh');
    const pasted = findItem(result.board, result.ids[0]!)!;
    expect(pasted.talc).toBe(board.active);
    // A copy of a locked item is free to move.
    expect(isLocked(pasted)).toBe(false);
    expect(findItem(result.board, 'fresh')!.talc).toBe(unit(board, 's8').talc);
    expect(graphic(result.board, 's4')).toBe(graphic(board, 's4'));
    expect(pasteItems(board, []).board).toBe(board);
  });

  it('shows the talc a copy lands on when it was hidden', () => {
    const talc = unit(board, 's8').talc;
    const hidden = {
      ...board,
      talcs: board.talcs.map((t) => (t.id === talc ? { ...t, on: false } : t)),
    };
    const result = duplicateItems(hidden, ['s8']);
    expect(result.board.talcs.find((t) => t.id === talc)!.on).toBe(true);
  });

  it('locks and unlocks items', () => {
    const locked = setLocked(board, ['s4', 'l1'], true);
    expect(isLocked(findItem(locked, 's4')!)).toBe(true);
    expect(isLocked(findItem(locked, 'l1')!)).toBe(true);
    expect(isLocked(findItem(locked, 's8')!)).toBe(false);
    expect(setLocked(locked, ['s4', 'l1'], true)).toBe(locked);
    // The lock is kept by the file format.
    const saved = parseBoard(JSON.parse(serialiseBoard(locked)));
    expect(isLocked(findItem(saved, 's4')!)).toBe(true);
    expect(checkBoard(locked)).toEqual([]);
    const open = setLocked(locked, ['s4', 'l1'], false);
    expect(isLocked(findItem(open, 's4')!)).toBe(false);
    expect('locked' in findItem(open, 's4')!).toBe(false);
  });

  it('changes the stacking order', () => {
    const small: Board = { ...board, items: board.items.slice(0, 5) };
    const [a, b, c, d, e] = small.items.map((item) => item.id) as [
      string,
      string,
      string,
      string,
      string,
    ];
    const order = (next: Board): string[] => next.items.map((item) => item.id);
    expect(order(reorderItems(small, [b], 'front'))).toEqual([a, c, d, e, b]);
    expect(order(reorderItems(small, [d], 'back'))).toEqual([d, a, b, c, e]);
    expect(order(reorderItems(small, [b], 'forward'))).toEqual([a, c, b, d, e]);
    expect(order(reorderItems(small, [d], 'backward'))).toEqual([a, b, d, c, e]);
    // A group keeps its own order and moves one place past its neighbour.
    expect(order(reorderItems(small, [b, c], 'forward'))).toEqual([a, d, b, c, e]);
    expect(order(reorderItems(small, [c, d], 'backward'))).toEqual([a, c, d, b, e]);
    expect(order(reorderItems(small, [a, c], 'front'))).toEqual([b, d, e, a, c]);
    // Already there: the same board comes back.
    expect(reorderItems(small, [e], 'front')).toBe(small);
    expect(reorderItems(small, [e], 'forward')).toBe(small);
    expect(reorderItems(small, [a], 'backward')).toBe(small);
    expect(reorderItems(small, ['nope'], 'front')).toBe(small);
    expect(order(small)).toEqual([a, b, c, d, e]);
  });

  it('puts other items in an item’s place', () => {
    const one = { ...findItem(board, 'k1')!, id: 'k1a' };
    const two = { ...findItem(board, 'k1')!, id: 'k1b' };
    const at = board.items.findIndex((item) => item.id === 's4');
    const next = replaceItem(board, 's4', [one, two]);
    expect(next.items.slice(at, at + 2).map((item) => item.id)).toEqual(['k1a', 'k1b']);
    expect(next.items).toHaveLength(board.items.length + 1);
    expect(replaceItem(board, 's4', []).items).toHaveLength(board.items.length - 1);
    expect(replaceItem(board, 'nope', [one])).toBe(board);
  });

  it('adds a graphic of a new type to a board that still loads and checks', () => {
    const next = addGraphic(board, {
      type: 'task-block',
      name: '',
      pts: [
        [0.01, 0.01],
        [0.02, 0.01],
        [0.015, 0.02],
      ],
      props: { side: 'hostile', status: 'planned' },
    });
    expect(checkBoard(next)).toEqual([]);
    expect(parseBoard(JSON.parse(serialiseBoard(next)))).toEqual(next);
  });
});

describe('rubbing out part of a stroke', () => {
  const line: Point[] = [
    [0, 0],
    [100, 0],
    [200, 0],
  ];

  it('leaves a stroke it does not touch alone', () => {
    expect(eraseStroke(line, undefined, [100, 50], 10)).toBeNull();
    expect(eraseStroke(line, undefined, [-30, 0], 10)).toBeNull();
    expect(eraseStroke([], undefined, [0, 0], 10)).toBeNull();
  });

  it('cuts a stroke in two at the edge of the eraser', () => {
    const pieces = eraseStroke(line, undefined, [150, 0], 10)!;
    expect(pieces).toHaveLength(2);
    expect(pieces[0]!.pts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
    ]);
    expect(pieces[1]!.pts).toEqual([
      [160, 0],
      [200, 0],
    ]);
    expect(pieces[0]!.pressure).toBeUndefined();
  });

  it('takes out a point the eraser covers, joining nothing across the gap', () => {
    const pieces = eraseStroke(line, undefined, [100, 0], 15)!;
    expect(pieces.map((p) => p.pts)).toEqual([
      [
        [0, 0],
        [85, 0],
      ],
      [
        [115, 0],
        [200, 0],
      ],
    ]);
  });

  it('shortens a stroke rubbed at its end, and removes one rubbed out whole', () => {
    const pieces = eraseStroke(line, undefined, [200, 0], 20)!;
    expect(pieces).toHaveLength(1);
    expect(pieces[0]!.pts[pieces[0]!.pts.length - 1]).toEqual([180, 0]);
    expect(eraseStroke(line, undefined, [100, 0], 500)).toEqual([]);
  });

  it('carries pen pressure across the cut', () => {
    const pieces = eraseStroke(line, [0.2, 0.6, 1], [150, 0], 10)!;
    expect(pieces[0]!.pressure).toHaveLength(3);
    expect(pieces[0]!.pressure![2]).toBeCloseTo(0.76, 9);
    expect(pieces[1]!.pressure![0]).toBeCloseTo(0.84, 9);
    expect(pieces[1]!.pressure![1]).toBe(1);
    for (const piece of pieces) expect(piece.pressure).toHaveLength(piece.pts.length);
    // Pressure that does not match the points is ignored rather than trusted.
    expect(eraseStroke(line, [0.5], [150, 0], 10)![0]!.pressure).toBeUndefined();
  });

  it('never makes a piece of one point or a NaN', () => {
    const wavy: Point[] = Array.from({ length: 60 }, (_, i) => [i * 5, Math.sin(i / 4) * 40]);
    for (let x = -20; x <= 320; x += 7) {
      const pieces = eraseStroke(wavy, undefined, [x, 10], 12);
      for (const piece of pieces ?? []) {
        expect(piece.pts.length).toBeGreaterThanOrEqual(2);
        for (const p of piece.pts) {
          expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
          // What is left is outside the eraser (allowing for rounding at its edge).
          expect(Math.hypot(p[0] - x, p[1] - 10)).toBeGreaterThan(12 - 1e-6);
        }
      }
    }
  });
});
