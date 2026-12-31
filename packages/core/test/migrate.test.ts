import { describe, expect, it } from 'vitest';
import type { Board, LonLat, V1Board } from '../src/index.js';
import {
  checkBoard,
  explainUnit,
  isGraphic,
  isInk,
  isUnit,
  isV1Board,
  isValidSidc,
  lonLatToTrainingArea,
  migrateV1,
  parseBoard,
  positionAt,
  seedBoard,
  seedV1,
  serialiseBoard,
  sidcToDescriptor,
  trainingAreaGridRef,
  trainingAreaGridRefXY,
  unitTitle,
  v1PhaseId,
  v1PointToLonLat,
} from '../src/index.js';
import { FIXED, clone, fixture, fixtureText, graphic, ink, unit } from './helpers.js';

const recceV1 = fixture('recce-patrol.v1.talc') as V1Board;
const kestrelV1 = fixture('iron-kestrel.v1.json') as V1Board;

type XY = [number, number];
const backToMetres = (p: LonLat): XY => {
  const [x, y] = lonLatToTrainingArea(p);
  return [Math.round(x), Math.round(y)];
};

/** Every position in the migrated board, converted back, must be the version 1 position. */
function expectSamePlaces(v1: V1Board, board: Board): void {
  expect(board.items).toHaveLength(v1.items.length);
  v1.items.forEach((old, i) => {
    const item = board.items[i]!;
    expect(item.id).toBe(old.id);
    expect(item.talc).toBe(old.talc);
    if (isUnit(item)) {
      const pos = old['pos'] as Record<string, XY | null>;
      expect(Object.keys(item.pos)).toEqual(Object.keys(pos).map((k) => v1PhaseId(Number(k))));
      for (const [k, p] of Object.entries(pos)) {
        const now = item.pos[v1PhaseId(Number(k))];
        if (p === null) expect(now).toBeNull();
        else {
          expect(backToMetres(now!)).toEqual(p);
          expect(trainingAreaGridRef(now!, 8)).toBe(trainingAreaGridRefXY(p[0], p[1], 8));
        }
      }
    } else if (isGraphic(item) || isInk(item)) {
      expect(item.pts.map(backToMetres)).toEqual(old['pts']);
      expect(item.from).toBe(v1PhaseId((old['from'] as number) ?? 0));
    } else {
      throw new Error(`unexpected item kind ${item.kind}`);
    }
  });
}

describe('the seed fixture', () => {
  it('seedV1 is exactly the prototype seed', () => {
    expect(clone(seedV1())).toEqual(kestrelV1);
  });
});

describe('migrating the recce patrol sample (packages/core/test/fixtures/recce-patrol.v1.talc)', () => {
  const board = parseBoard(recceV1, FIXED);

  it('is recognised as version 1 and comes out as a tidy version 2 board', () => {
    expect(isV1Board(recceV1)).toBe(true);
    expect(board.v).toBe(2);
    expect(board.id).toBe('b-test');
    expect(board.created).toBe(FIXED.now);
    expect(board.modified).toBe(FIXED.now);
    expect(board.title).toBe('1 Section recce patrol');
    expect(board.sub).toBe('Fictional training scenario · Training Area 4');
    expect(board.basemap).toEqual({ kind: 'training-area' });
    expect(board.active).toBe('patrol');
    expect(board.talcs).toEqual(recceV1.talcs);
    expect(checkBoard(board)).toEqual([]);
  });

  it('gives phases ids and keeps their names and notes', () => {
    expect(board.phases.map((p) => p.id)).toEqual(['p0', 'p1', 'p2']);
    expect(board.phases.map((p) => p.name)).toEqual(['Patrol base', 'RV 1', 'OP']);
    expect(board.phases[1]!.note).toBe(recceV1.phases[1]!.note);
  });

  it('has the same number of units, with valid codes that mean the same thing', () => {
    const units = board.items.filter(isUnit);
    expect(units).toHaveLength(3);
    expect(units.map((u) => u.sidc)).toEqual([
      '10031000131211000000',
      '10061010131211000000',
      '10061000131211000000',
    ]);
    for (const u of units) expect(isValidSidc(u.sidc)).toBe(true);
    expect(unitTitle(units[0]!.sidc)).toBe('Friendly infantry section');
    expect(unitTitle(units[1]!.sidc)).toBe('Enemy planned infantry section');
    expect(units[0]).toMatchObject({
      designation: '1 Sect',
      higher: '2 Pl',
      note: 'Recce patrol. Observe and report; avoid contact.',
    });
    // None of the version 1 unit fields are left behind.
    for (const key of ['a', 'fn', 'ech', 'hq', 'planned', 'des']) {
      expect(units.every((u) => !(key in u))).toBe(true);
    }
  });

  it('lands known positions where expected in lon/lat', () => {
    const sect = unit(board, 'sect');
    expect(sect.pos).toEqual({
      p0: [0.014373, 0.0215596], // Ashcombe, area metres 1600, 4600
      p1: v1PointToLonLat([3330, 3080]),
      p2: [0.0504853, 0.0389869], // the OP, area metres 5620, 2660
    });
    expect(trainingAreaGridRef(sect.pos['p0']!)).toBe('4160 3240');
    expect(unit(board, 'en-reported').pos).toEqual({ p0: [0.0476107, 0.0323394], p2: null });
    expect(unit(board, 'en-confirmed').pos).toEqual({ p2: [0.0476107, 0.0323394] });
  });

  it('converts every position back to the same metres and grid reference', () => {
    expectSamePlaces(recceV1, board);
  });

  it('wires phase ids into positions and spans', () => {
    const reported = unit(board, 'en-reported');
    const confirmed = unit(board, 'en-confirmed');
    expect(positionAt(board, reported, 'p0')).not.toBeNull();
    expect(positionAt(board, reported, 'p1')).toEqual(reported.pos['p0']);
    expect(positionAt(board, reported, 'p2')).toBeNull();
    expect(positionAt(board, confirmed, 'p1')).toBeNull();
    expect(positionAt(board, confirmed, 'p2')).not.toBeNull();
    expect(ink(board, 'leg0').from).toBe('p1');
    expect(ink(board, 'leg1').from).toBe('p2');
    expect(graphic(board, 'obj').from).toBe('p0');
  });

  it('turns the area into an objective and keeps ink colours', () => {
    expect(graphic(board, 'obj')).toMatchObject({
      kind: 'graphic',
      type: 'objective',
      name: 'OSPREY',
    });
    expect(graphic(board, 'obj').pts).toHaveLength(8);
    expect(ink(board, 'leg0').colour).toBe('#2f62d9');
    expect('color' in ink(board, 'leg0')).toBe(false);
    expect(ink(board, 'arc')).toMatchObject({ colour: '#2f62d9', from: 'p2' });
    expect(ink(board, 'arc').pts.length).toBe((recceV1.items[1]!['pts'] as unknown[]).length);
  });

  it('reads the file text directly too', () => {
    expect(parseBoard(fixtureText('recce-patrol.v1.talc'), FIXED)).toEqual(board);
  });
});

describe('migrating the demo board (src/seed.js)', () => {
  const board = parseBoard(kestrelV1, FIXED);

  it('keeps every item, talc and phase', () => {
    expect(board.title).toBe('Exercise IRON KESTREL');
    expect(board.talcs.map((t) => t.name)).toEqual([
      'Own forces',
      'Enemy',
      'Control measures',
      'Chinagraph',
    ]);
    expect(board.phases.map((p) => p.id)).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(board.phases.map((p) => p.name)).toEqual([
      'Assembly',
      'Cross the SL',
      'Seize OBJ FALCON',
      'Exploit to OBJ HAWK',
    ]);
    expect(board.items).toHaveLength(21);
    expect(board.items.filter(isUnit)).toHaveLength(14);
    expect(board.items.filter(isGraphic)).toHaveLength(6);
    expect(board.items.filter(isInk)).toHaveLength(1);
    expect(checkBoard(board)).toEqual([]);
  });

  it('gives every unit a valid code that reads back as the version 1 unit', () => {
    for (const old of kestrelV1.items.filter((i) => i.kind === 'unit')) {
      const u = unit(board, old.id);
      expect(isValidSidc(u.sidc), u.sidc).toBe(true);
      expect(sidcToDescriptor(u.sidc)).toEqual({
        a: old['a'],
        fn: old['fn'],
        ech: old['ech'],
        ...(old['hq'] ? { hq: true } : {}),
        ...(old['planned'] ? { planned: true } : {}),
      });
      expect(u.designation).toBe(old['des']);
      expect(u.higher).toBe(old['higher']);
    }
    expect(unit(board, 's8').sidc).toBe('10031002151211020000');
    expect(explainUnit(unit(board, 's8')).title).toBe(
      'Friendly mechanised infantry company headquarters',
    );
    expect(unit(board, 's19').sidc).toBe('10061000141205000000');
    expect(unit(board, 's21').sidc).toBe('10061010151303000000');
    expect(unitTitle(unit(board, 's21').sidc)).toBe('Enemy planned artillery battery');
  });

  it('lands known positions where expected in lon/lat', () => {
    expect(unit(board, 's8').pos['p0']).toEqual([0.0112289, 0.0166188]); // area metres 1250, 5150
    expect(trainingAreaGridRef(unit(board, 's8').pos['p0']!)).toBe('4125 3185');
    // Every position is inside the area, just north-east of latitude 0, longitude 0.
    for (const u of board.items.filter(isUnit)) {
      for (const p of Object.values(u.pos)) {
        if (!p) continue;
        expect(p[0]).toBeGreaterThan(0);
        expect(p[0]).toBeLessThan(0.0898316);
        expect(p[1]).toBeGreaterThan(0);
        expect(p[1]).toBeLessThan(0.0628822);
      }
    }
  });

  it('converts every position back to the same metres and grid reference', () => {
    expectSamePlaces(kestrelV1, board);
  });

  it('maps line, axis, area and ink onto graphic types and ink', () => {
    expect(board.items.filter(isGraphic).map((g) => [g.id, g.type, g.name, g.from])).toEqual([
      ['s1', 'objective', 'FALCON', 'p0'],
      ['s2', 'objective', 'HAWK', 'p0'],
      ['s3', 'start-line', '', 'p0'],
      ['s4', 'phase-line', 'RED', 'p0'],
      ['s5', 'phase-line', 'BLUE', 'p0'],
      ['s6', 'axis', 'KESTREL', 'p0'],
    ]);
    const stroke = ink(board, 's7');
    expect(stroke.colour).toBe('#c8372d');
    expect(stroke.from).toBe('p0');
    expect('name' in stroke).toBe(false);
    expect(stroke.pts).toHaveLength(11);
  });

  it('keeps who is where in each phase', () => {
    const at = (id: string, phase: string) => positionAt(board, unit(board, id), phase);
    // The anti-tank section has no move in phase 1, so it stays put.
    expect(at('s14', 'p1')).toEqual(at('s14', 'p0'));
    expect(at('s14', 'p2')).not.toEqual(at('s14', 'p0'));
    // The enemy platoon is destroyed in the last phase; the enemy recce leaves in phase 1.
    expect(at('s17', 'p2')).not.toBeNull();
    expect(at('s17', 'p3')).toBeNull();
    expect(at('s20', 'p0')).not.toBeNull();
    expect(at('s20', 'p1')).toBeNull();
    expect(at('s20', 'p3')).toBeNull();
    // The battery never moves.
    expect(at('s15', 'p3')).toEqual(at('s15', 'p0'));
  });

  it('is what seedBoard returns', () => {
    expect(seedBoard(FIXED)).toEqual(board);
  });
});

describe('migration in general', () => {
  it('is repeatable, and a migrated board saves and loads as itself', () => {
    const a = parseBoard(kestrelV1, FIXED);
    const b = parseBoard(clone(kestrelV1), FIXED);
    expect(a).toEqual(b);
    expect(parseBoard(serialiseBoard(a))).toEqual(a);
  });

  it('does not change the version 1 board it is given', () => {
    const before = clone(recceV1);
    parseBoard(recceV1, FIXED);
    migrateV1(recceV1, FIXED);
    expect(recceV1).toEqual(before);
  });

  it('makes up an id and timestamps when none are given', () => {
    const board = parseBoard(recceV1);
    expect(board.id).toMatch(/^b[a-z0-9]{10}$/);
    expect(Number.isNaN(Date.parse(board.created))).toBe(false);
    expect(board.modified).toBe(board.created);
    expect(parseBoard(recceV1).id).not.toBe(board.id);
  });

  it('copes with the odd things a version 1 file can hold', () => {
    const odd = {
      // No "v" at all: the prototype opened these too.
      title: 'Odd',
      author: 'someone',
      talcs: [{ id: 't', name: 'Only', on: true, tint: 'red' }],
      phases: [{ name: 'One' }, { name: 'Two', note: 'n', weather: 'rain' }],
      items: [
        {
          id: 'a',
          kind: 'line',
          talc: 't',
          name: 'X',
          pts: [
            [0, 7000],
            [1000, 6000],
          ],
        },
        {
          id: 'b',
          kind: 'line',
          talc: 't',
          name: 'Y',
          type: 'bdy',
          pts: [
            [0, 0],
            [10, 10],
          ],
          from: 9,
        },
        {
          id: 'c',
          kind: 'line',
          talc: 't',
          name: 'Z',
          type: 'mystery',
          pts: [
            [0, 0],
            [10, 10],
          ],
          from: 1,
        },
        {
          id: 'd',
          kind: 'unit',
          talc: 't',
          a: 'Q',
          fn: 'wizard',
          ech: '',
          pos: { 0: [5000, 3500], 1: null, 7: [1, 1] },
          mood: 'keen',
        },
        { id: 'e', kind: 'hologram', talc: 't', pts: [[1, 2]], from: 1 },
        {
          id: 'f',
          kind: 'ink',
          talc: 't',
          pts: [[0, 0], [5, 5], 'junk'],
          color: '#101012',
          name: 'scribble',
        },
        {
          id: 'g',
          kind: 'ink',
          talc: 't',
          pts: [
            [0, 0],
            [5, 5],
          ],
        },
      ],
    };
    expect(isV1Board(odd)).toBe(true);
    const board = parseBoard(odd, FIXED) as Board & Record<string, unknown>;
    expect(board['author']).toBe('someone');
    expect(board.sub).toBe('');
    expect(board.active).toBe('t');
    expect(board.talcs[0]).toEqual({ id: 't', name: 'Only', on: true, tint: 'red' });
    expect(board.phases).toEqual([
      { id: 'p0', name: 'One', note: '' },
      { id: 'p1', name: 'Two', note: 'n', weather: 'rain' },
    ]);
    expect(graphic(board, 'a')).toMatchObject({ type: 'phase-line', from: 'p0' });
    expect(graphic(board, 'a').pts).toEqual([
      [0, 0],
      [0.0089832, 0.0089832], // 1000 m east and north of the south-west corner
    ]);
    expect(graphic(board, 'b')).toMatchObject({ type: 'boundary', from: 'p1' });
    expect(graphic(board, 'c')).toMatchObject({ type: 'phase-line', from: 'p1' });
    const d = unit(board, 'd') as ReturnType<typeof unit> & Record<string, unknown>;
    expect(d.sidc).toBe('10031000001211000000');
    expect(d.pos).toEqual({ p0: v1PointToLonLat([5000, 3500]), p1: null });
    expect(d['mood']).toBe('keen');
    expect(board.items[4]).toEqual({
      id: 'e',
      kind: 'hologram',
      talc: 't',
      pts: [[1, 2]],
      from: 1,
    });
    expect(ink(board, 'f')).toMatchObject({ colour: '#101012', name: 'scribble', from: 'p0' });
    expect(ink(board, 'f').pts).toHaveLength(2);
    expect('colour' in ink(board, 'g')).toBe(false);
    expect('name' in ink(board, 'g')).toBe(false);
  });

  it('does not mistake other things for version 1 boards', () => {
    expect(isV1Board({ v: 2, items: [], talcs: [], phases: [] })).toBe(false);
    expect(isV1Board({ v: 1, items: [] })).toBe(false);
    expect(isV1Board(null)).toBe(false);
    expect(isV1Board([])).toBe(false);
  });
});
