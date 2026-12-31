import { describe, expect, it } from 'vitest';
import type { Board, LonLat } from '../src/index.js';
import {
  BUILT_IN_GRAPHIC_TYPES,
  CHINAGRAPH,
  addGraphic,
  addInk,
  addItem,
  addLabel,
  addPhase,
  addTalc,
  addUnit,
  checkBoard,
  clearUnitMove,
  createBoard,
  deleteItem,
  deleteItems,
  deletePhase,
  deleteTalc,
  distance,
  duplicateItem,
  easeInOut,
  findItem,
  findPhase,
  findTalc,
  graphicLabel,
  graphicType,
  graphicTypes,
  interpolatedPosition,
  isItemVisible,
  moveUnit,
  moveVertex,
  newId,
  nextGraphicName,
  parseBoard,
  phaseIndex,
  positionAt,
  registerGraphicType,
  renamePhase,
  renameTalc,
  reorderPhase,
  reorderTalc,
  seedBoard,
  serialiseBoard,
  setActiveTalc,
  setExt,
  setItemPoints,
  showAllTalcs,
  soloTalc,
  talcForAffiliation,
  talcForMark,
  toLocal,
  toggleTalc,
  touch,
  translateItem,
  unitLeaves,
  unitMove,
  unitReturns,
  updateBoard,
  updateGraphic,
  updateInk,
  updateItem,
  updateLabel,
  updatePhase,
  updateTalc,
  updateUnit,
  visibleItems,
} from '../src/index.js';
import { FIXED, clone, graphic, ink, label, unit } from './helpers.js';

const FRIEND = '10031000141211000000';
const ENEMY = '10061000141205000000';
const A: LonLat = [0.01, 0.01];
const B: LonLat = [0.03, 0.03];
const C: LonLat = [0.05, 0.05];

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/**
 * Four phases p0..p3, four talcs t1..t4, and one of everything. Deep-frozen, so any op that tried
 * to change its input instead of copying would throw.
 */
function base(): Board {
  let b = createBoard({ ...FIXED, title: 'Ops', phases: ['A', 'B', 'C', 'D'] });
  b = addUnit(b, { id: 'u1', sidc: FRIEND, at: A, designation: '1' });
  b = moveUnit(b, 'u1', 'p2', B);
  b = addUnit(b, { id: 'u2', sidc: ENEMY, at: C, phase: 'p1', talc: 't2' });
  b = unitLeaves(b, 'u2', 'p3');
  b = addGraphic(b, {
    id: 'g1',
    type: 'phase-line',
    talc: 't3',
    from: 'p1',
    pts: [
      [0.02, 0],
      [0.02, 0.03],
      [0.02, 0.06],
    ],
  });
  b = addGraphic(b, {
    id: 'g2',
    type: 'objective',
    talc: 't3',
    from: 'p1',
    until: 'p2',
    pts: [
      [0.04, 0.04],
      [0.05, 0.04],
      [0.045, 0.05],
    ],
  });
  b = addInk(b, { id: 'k1', talc: 't4', colour: '#c8372d', pts: [A, B, C] });
  b = addLabel(b, { id: 'l1', talc: 't3', text: 'FUP', at: A, from: 'p2', until: 'p2' });
  return deepFreeze(b);
}

const ids = (b: Board): string[] => b.items.map((i) => i.id);
const phases = (b: Board): string[] => b.phases.map((p) => p.id);
const where = (b: Board, id: string): (LonLat | null)[] =>
  b.phases.map((p) => positionAt(b, unit(b, id), p.id));
const shows = (b: Board, id: string): string[] =>
  b.phases.filter((p) => isItemVisible(b, findItem(b, id)!, p.id)).map((p) => p.id);

describe('createBoard and newId', () => {
  it('makes a valid empty board with the default talcs', () => {
    const b = createBoard(FIXED);
    expect(b).toEqual({
      v: 2,
      id: 'b-test',
      title: 'Untitled board',
      sub: '',
      created: FIXED.now,
      modified: FIXED.now,
      basemap: { kind: 'training-area' },
      talcs: [
        { id: 't1', name: 'Own forces', on: true },
        { id: 't2', name: 'Enemy', on: true },
        { id: 't3', name: 'Control measures', on: true },
        { id: 't4', name: 'Chinagraph', on: true },
      ],
      active: 't1',
      phases: [{ id: 'p0', name: 'Phase 0', note: '' }],
      items: [],
    });
    const custom = createBoard({
      title: 'T',
      sub: 'S',
      basemap: { kind: 'world' },
      talcs: ['One'],
      now: new Date(0),
    });
    expect(custom).toMatchObject({
      title: 'T',
      sub: 'S',
      basemap: { kind: 'world' },
      created: '1970-01-01T00:00:00.000Z',
    });
    expect(custom.talcs).toHaveLength(1);
    expect(custom.id).toMatch(/^b[a-z0-9]{10}$/);
  });

  it('makes ids that do not repeat', () => {
    const seen = new Set(Array.from({ length: 2000 }, () => newId()));
    expect(seen.size).toBe(2000);
    expect(newId('p')).toMatch(/^p[a-z0-9]{10}$/);
  });
});

describe('the base board', () => {
  it('is valid and tidy', () => {
    const b = base();
    expect(parseBoard(serialiseBoard(b))).toEqual(b);
    expect(checkBoard(b)).toEqual([]);
  });
});

describe('lookups', () => {
  const b = base();
  it('finds items, talcs and phases by id', () => {
    expect(findItem(b, 'g1')?.kind).toBe('graphic');
    expect(findItem(b, 'nope')).toBeUndefined();
    expect(findTalc(b, 't2')?.name).toBe('Enemy');
    expect(findTalc(b, 'nope')).toBeUndefined();
    expect(findPhase(b, 'p3')?.name).toBe('D');
    expect(findPhase(b, 'nope')).toBeUndefined();
    expect(phaseIndex(b, 'p0')).toBe(0);
    expect(phaseIndex(b, 'p3')).toBe(3);
    expect(phaseIndex(b, 'nope')).toBe(-1);
  });
});

describe('positions through the phases', () => {
  const b = base();

  it('inherits the latest earlier position', () => {
    expect(where(b, 'u1')).toEqual([A, A, B, B]);
  });

  it('is off the board before arriving and after leaving', () => {
    expect(where(b, 'u2')).toEqual([null, C, C, null]);
    expect(positionAt(b, unit(b, 'u1'), 'no-such-phase')).toBeNull();
  });

  it('ignores positions for phases that do not exist', () => {
    const odd = updateUnit(b, 'u1', { pos: { ...unit(b, 'u1').pos, ghost: C } });
    expect(where(odd, 'u1')).toEqual([A, A, B, B]);
  });

  it('eases playback', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.25)).toBeLessThan(0.25);
    expect(easeInOut(0.75)).toBeGreaterThan(0.75);
  });

  it('interpolates a move, fades arrivals in and departures out', () => {
    const u1 = unit(b, 'u1');
    const u2 = unit(b, 'u2');
    expect(interpolatedPosition(b, u1, 'p1', 'p2', 0)).toEqual({
      at: [A[0], expect.closeTo(A[1], 12)],
      opacity: 1,
    });
    const end = interpolatedPosition(b, u1, 'p1', 'p2', 1)!;
    expect(end.at[0]).toBeCloseTo(B[0], 12);
    expect(end.at[1]).toBeCloseTo(B[1], 12);
    const mid = interpolatedPosition(b, u1, 'p1', 'p2', 0.5)!;
    expect(mid.opacity).toBe(1);
    expect(mid.at[0]).toBeCloseTo(0.02, 9);
    expect(mid.at[1]).toBeCloseTo(0.02, 6);
    const quarter = interpolatedPosition(b, u1, 'p1', 'p2', 0.25)!;
    expect(quarter.at[0]).toBeCloseTo(A[0] + (B[0] - A[0]) * easeInOut(0.25), 9);
    const linear = interpolatedPosition(b, u1, 'p1', 'p2', 0.25, (t) => t)!;
    expect(linear.at[0]).toBeCloseTo(0.015, 9);
    // Backwards works too, and t is clamped.
    expect(interpolatedPosition(b, u1, 'p2', 'p1', 1)!.at[0]).toBeCloseTo(A[0], 12);
    expect(interpolatedPosition(b, u1, 'p1', 'p2', 7)!.at[0]).toBeCloseTo(B[0], 12);
    // Not moving: stays put, fully solid.
    expect(interpolatedPosition(b, u1, 'p0', 'p1', 0.3)).toEqual({
      at: [A[0], expect.closeTo(A[1], 12)],
      opacity: 1,
    });
    // Arriving and leaving.
    expect(interpolatedPosition(b, u2, 'p0', 'p1', 0.5)).toEqual({ at: C, opacity: 0.5 });
    expect(interpolatedPosition(b, u2, 'p2', 'p3', 0.5)).toEqual({ at: C, opacity: 0.5 });
    expect(interpolatedPosition(b, u2, 'p2', 'p3', 1)).toEqual({ at: C, opacity: 0 });
    expect(interpolatedPosition(b, u2, 'p3', 'p0', 0.5)).toBeNull();
  });

  it('reports the move into a phase, for trails', () => {
    expect(unitMove(b, unit(b, 'u1'), 'p2')).toEqual({ from: A, to: B });
    expect(unitMove(b, unit(b, 'u1'), 'p1')).toEqual({ from: A, to: A });
    expect(unitMove(b, unit(b, 'u1'), 'p0')).toBeNull();
    expect(unitMove(b, unit(b, 'u2'), 'p1')).toBeNull();
    expect(unitMove(b, unit(b, 'u2'), 'p3')).toBeNull();
  });
});

describe('visibility', () => {
  const b = base();

  it('follows positions and spans', () => {
    expect(shows(b, 'u1')).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(shows(b, 'u2')).toEqual(['p1', 'p2']);
    expect(shows(b, 'g1')).toEqual(['p1', 'p2', 'p3']);
    expect(shows(b, 'g2')).toEqual(['p1', 'p2']);
    expect(shows(b, 'k1')).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(shows(b, 'l1')).toEqual(['p2']);
    expect(visibleItems(b, 'p0').map((i) => i.id)).toEqual(['u1', 'k1']);
    expect(visibleItems(b, 'p2').map((i) => i.id)).toEqual(['u1', 'u2', 'g1', 'g2', 'k1', 'l1']);
    expect(visibleItems(b, 'no-such-phase')).toEqual([]);
  });

  it('follows talcs, unless told to ignore them', () => {
    const hidden = toggleTalc(b, 't3', false);
    expect(visibleItems(hidden, 'p2').map((i) => i.id)).toEqual(['u1', 'u2', 'k1']);
    expect(visibleItems(hidden, 'p2', { ignoreTalcs: true })).toHaveLength(6);
    const lost = updateItem(b, 'k1', { talc: 'gone' });
    expect(isItemVisible(lost, findItem(lost, 'k1')!, 'p0')).toBe(false);
  });

  it('treats a span that names a missing phase as open-ended', () => {
    const odd = updateGraphic(b, 'g2', { from: 'ghost', until: 'ghost' });
    expect(shows(odd, 'g2')).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('never shows items of unknown kinds', () => {
    const odd = addItem(b, { id: 'x', kind: 'range-ring', talc: 't1' });
    expect(isItemVisible(odd, findItem(odd, 'x')!, 'p0')).toBe(false);
  });
});

describe('board details', () => {
  const b = base();

  it('updates and clears details', () => {
    const next = updateBoard(b, {
      title: 'New',
      sub: 'Sub',
      marking: { text: 'EXERCISE' },
      hHour: '2026-06-01T06:00:00.000Z',
      view: { centre: A, zoom: 12 },
      basemap: { kind: 'world' },
    });
    expect(next).toMatchObject({
      title: 'New',
      sub: 'Sub',
      marking: { text: 'EXERCISE' },
      basemap: { kind: 'world' },
    });
    expect(next.items).toBe(b.items);
    const cleared = updateBoard(next, { marking: undefined, hHour: undefined });
    expect('marking' in cleared).toBe(false);
    expect('hHour' in cleared).toBe(false);
    expect(cleared.view).toEqual({ centre: A, zoom: 12 });
  });

  it('stamps the modified time only when asked', () => {
    expect(touch(b, '2027-01-01T00:00:00.000Z').modified).toBe('2027-01-01T00:00:00.000Z');
    expect(touch(b, new Date(86400000)).modified).toBe('1970-01-02T00:00:00.000Z');
    expect(touch(b).created).toBe(b.created);
    expect(moveUnit(b, 'u1', 'p3', C).modified).toBe(b.modified);
  });

  it("keeps each feature's data apart under ext", () => {
    let next = setExt(b, 'route-cards', { cards: [1] });
    next = setExt(next, 'terrain', { los: true });
    expect(next.ext).toEqual({ 'route-cards': { cards: [1] }, terrain: { los: true } });
    next = setExt(next, 'route-cards', undefined);
    expect(next.ext).toEqual({ terrain: { los: true } });
    expect(b.ext).toBeUndefined();
  });
});

describe('talcs', () => {
  const b = base();

  it('adds a talc on top and makes it active', () => {
    const next = addTalc(b, { id: 't5' });
    expect(next.talcs[4]).toEqual({ id: 't5', name: 'Talc 5', on: true });
    expect(next.active).toBe('t5');
    expect(addTalc(b, { id: 't5', name: 'Fires' }).talcs[4]!.name).toBe('Fires');
    expect(addTalc(b, { id: 't1' })).toBe(b);
    expect(addTalc(b).talcs[4]!.id).toMatch(/^t[a-z0-9]{10}$/);
  });

  it('renames and updates', () => {
    expect(findTalc(renameTalc(b, 't2', 'OPFOR'), 't2')!.name).toBe('OPFOR');
    const locked = updateTalc(b, 't2', { locked: true, opacity: 0.5 });
    expect(findTalc(locked, 't2')).toEqual({
      id: 't2',
      name: 'Enemy',
      on: true,
      locked: true,
      opacity: 0.5,
    });
    expect('opacity' in findTalc(updateTalc(locked, 't2', { opacity: undefined }), 't2')!).toBe(
      false,
    );
    expect(renameTalc(b, 'nope', 'x')).toBe(b);
    expect(locked.talcs[0]).toBe(b.talcs[0]);
  });

  it('toggles, solos and shows all', () => {
    expect(findTalc(toggleTalc(b, 't2'), 't2')!.on).toBe(false);
    expect(findTalc(toggleTalc(toggleTalc(b, 't2'), 't2'), 't2')!.on).toBe(true);
    expect(toggleTalc(b, 't2', true)).toBe(b);
    expect(toggleTalc(b, 'nope')).toBe(b);
    const solo = soloTalc(b, 't3');
    expect(solo.talcs.map((t) => t.on)).toEqual([false, false, true, false]);
    expect(soloTalc(b, 'nope')).toBe(b);
    expect(showAllTalcs(solo).talcs.every((t) => t.on)).toBe(true);
    expect(showAllTalcs(b)).toBe(b);
  });

  it('reorders the stack', () => {
    expect(reorderTalc(b, 't1', 2).talcs.map((t) => t.id)).toEqual(['t2', 't3', 't1', 't4']);
    expect(reorderTalc(b, 't4', 0).talcs.map((t) => t.id)).toEqual(['t4', 't1', 't2', 't3']);
    expect(reorderTalc(b, 't1', 99).talcs.map((t) => t.id)).toEqual(['t2', 't3', 't4', 't1']);
    expect(reorderTalc(b, 't2', 1)).toBe(b);
    expect(reorderTalc(b, 'nope', 0)).toBe(b);
  });

  it('sets the active talc', () => {
    expect(setActiveTalc(b, 't3').active).toBe('t3');
    expect(setActiveTalc(b, 't1')).toBe(b);
    expect(setActiveTalc(b, 'nope')).toBe(b);
  });

  it('deletes a talc with its items, but never the last one', () => {
    const next = deleteTalc(b, 't3');
    expect(next.talcs.map((t) => t.id)).toEqual(['t1', 't2', 't4']);
    expect(ids(next)).toEqual(['u1', 'u2', 'k1']);
    expect(next.active).toBe('t1');
    expect(deleteTalc(b, 't1').active).toBe('t2');
    expect(deleteTalc(b, 'nope')).toBe(b);
    const withUnknown = addItem(b, { id: 'x', kind: 'range-ring', talc: 't3' });
    expect(ids(deleteTalc(withUnknown, 't3'))).toEqual(['u1', 'u2', 'k1']);
    let one = b;
    for (const id of ['t1', 't2', 't3']) one = deleteTalc(one, id);
    expect(one.talcs.map((t) => t.id)).toEqual(['t4']);
    expect(deleteTalc(one, 't4')).toBe(one);
  });

  it('suggests talcs by name, as the prototype did', () => {
    expect(talcForAffiliation(b, 'H')).toBe('t2');
    expect(talcForAffiliation(b, 'F')).toBe('t1');
    expect(talcForAffiliation(b, 'N')).toBeNull();
    expect(talcForAffiliation(renameTalc(b, 't2', 'Other'), 'H')).toBeNull();
    // The active talc holds forces, so marks go to their own talcs.
    expect(talcForMark(b, 'graphic')).toBe('t3');
    expect(talcForMark(b, 'ink')).toBe('t4');
    expect(talcForMark(setActiveTalc(b, 't2'), 'graphic')).toBe('t3');
    // On any other talc they stay where the user is working.
    expect(talcForMark(setActiveTalc(b, 't4'), 'graphic')).toBe('t4');
    expect(talcForMark(deleteTalc(b, 't3'), 'graphic')).toBe('t1');
  });
});

describe('phases', () => {
  const b = base();

  it('adds a phase at the end or after another, changing nothing else', () => {
    const end = addPhase(b, { id: 'pz' });
    expect(phases(end)).toEqual(['p0', 'p1', 'p2', 'p3', 'pz']);
    expect(findPhase(end, 'pz')).toEqual({ id: 'pz', name: 'Phase 4', note: '' });
    expect(end.items).toBe(b.items);
    expect(where(end, 'u1')).toEqual([A, A, B, B, B]);
    expect(where(end, 'u2')).toEqual([null, C, C, null, null]);

    const mid = addPhase(b, { id: 'pm', after: 'p1', name: 'Pause', note: 'Wait.', offsetMin: 30 });
    expect(phases(mid)).toEqual(['p0', 'p1', 'pm', 'p2', 'p3']);
    expect(findPhase(mid, 'pm')).toEqual({ id: 'pm', name: 'Pause', note: 'Wait.', offsetMin: 30 });
    // Units stay where they were in the new phase; spans are untouched.
    expect(where(mid, 'u1')).toEqual([A, A, A, B, B]);
    expect(shows(mid, 'g2')).toEqual(['p1', 'pm', 'p2']);
    expect(shows(mid, 'l1')).toEqual(['p2']);

    expect(findPhase(addPhase(b, { id: 'pn', after: 'p0' }), 'pn')!.name).toBe('Phase 1');
    expect(phases(addPhase(b, { id: 'pq', after: 'nope' }))).toEqual([
      'p0',
      'p1',
      'p2',
      'p3',
      'pq',
    ]);
    expect(addPhase(b, { id: 'p1' })).toBe(b);
    expect(addPhase(b).phases[4]!.id).toMatch(/^p[a-z0-9]{10}$/);
  });

  it('renames and updates', () => {
    expect(findPhase(renamePhase(b, 'p1', 'Advance'), 'p1')!.name).toBe('Advance');
    const timed = updatePhase(b, 'p1', { note: 'Go.', offsetMin: -15 });
    expect(findPhase(timed, 'p1')).toEqual({ id: 'p1', name: 'B', note: 'Go.', offsetMin: -15 });
    expect(
      'offsetMin' in findPhase(updatePhase(timed, 'p1', { offsetMin: undefined }), 'p1')!,
    ).toBe(false);
    expect(updatePhase(b, 'nope', { name: 'x' })).toBe(b);
    expect(timed.items).toBe(b.items);
  });

  it('reorders: a phase takes its moves with it', () => {
    // Move C (where u1 goes to B) to the front.
    const next = reorderPhase(b, 'p2', 0);
    expect(phases(next)).toEqual(['p2', 'p0', 'p1', 'p3']);
    expect(unit(next, 'u1').pos).toEqual(unit(b, 'u1').pos);
    expect(where(next, 'u1')).toEqual([B, A, A, A]);
    // u2 arrives in p1 and leaves in p3, wherever those now fall.
    expect(where(next, 'u2')).toEqual([null, null, C, null]);
    expect(reorderPhase(b, 'p0', 3).phases.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p0']);
    expect(reorderPhase(b, 'p1', 1)).toBe(b);
    expect(reorderPhase(b, 'nope', 0)).toBe(b);
  });

  it('reorders: spans follow their phases, and are swapped if they turn inside out', () => {
    // g2 shows from p1 until p2. Put p2 before p1.
    const next = reorderPhase(b, 'p2', 1);
    expect(phases(next)).toEqual(['p0', 'p2', 'p1', 'p3']);
    expect(graphic(next, 'g2')).toMatchObject({ from: 'p2', until: 'p1' });
    expect(shows(next, 'g2')).toEqual(['p2', 'p1']);
    expect(shows(next, 'g1')).toEqual(['p1', 'p3']);
    expect(shows(next, 'l1')).toEqual(['p2']);
    expect(graphic(next, 'g1')).toBe(graphic(b, 'g1'));
  });

  it('deletes a middle phase without changing what the others look like', () => {
    const next = deletePhase(b, 'p2');
    expect(phases(next)).toEqual(['p0', 'p1', 'p3']);
    // u1 moved to B in p2; that move is carried into p3.
    expect(unit(next, 'u1').pos).toEqual({ p0: A, p3: B });
    expect(where(next, 'u1')).toEqual([A, A, B]);
    // u2 already has an entry in p3 (it leaves), so nothing is carried.
    expect(where(next, 'u2')).toEqual([null, C, null]);
    expect(shows(next, 'g1')).toEqual(['p1', 'p3']);
    // g2 ended in p2: now it ends in p1.
    expect(graphic(next, 'g2')).toMatchObject({ from: 'p1', until: 'p1' });
    expect(shows(next, 'g2')).toEqual(['p1']);
    // The label only ever showed in p2, so it goes with it.
    expect(ids(next)).toEqual(['u1', 'u2', 'g1', 'g2', 'k1']);
    expect(checkBoard(next)).toEqual([]);
  });

  it('every surviving phase looks the same after any single deletion', () => {
    const boards = [b, seedBoard(FIXED)];
    for (const board of boards) {
      for (const gone of board.phases) {
        const next = deletePhase(board, gone.id);
        expect(checkBoard(next)).toEqual([]);
        for (const phase of next.phases) {
          const before = visibleItems(board, phase.id);
          const after = visibleItems(next, phase.id);
          expect(after.map((i) => i.id)).toEqual(before.map((i) => i.id));
          for (const item of after) {
            if (item.kind !== 'unit') continue;
            expect(positionAt(next, unit(next, item.id), phase.id)).toEqual(
              positionAt(board, unit(board, item.id), phase.id),
            );
          }
        }
      }
    }
  });

  it('deletes the first phase: opening positions carry into the next', () => {
    const next = deletePhase(b, 'p0');
    expect(phases(next)).toEqual(['p1', 'p2', 'p3']);
    expect(unit(next, 'u1').pos).toEqual({ p1: A, p2: B });
    expect(where(next, 'u1')).toEqual([A, B, B]);
    expect(ink(next, 'k1')).toBe(ink(b, 'k1'));
  });

  it('deletes the last phase: its moves and anything only in it are dropped', () => {
    let board = addGraphic(b, { id: 'g3', type: 'axis', talc: 't3', from: 'p3', pts: [A, B] });
    board = addUnit(board, { id: 'u3', sidc: FRIEND, at: C, phase: 'p3' });
    board = moveUnit(board, 'u1', 'p3', C);
    const next = deletePhase(board, 'p3');
    expect(phases(next)).toEqual(['p0', 'p1', 'p2']);
    expect(unit(next, 'u1').pos).toEqual({ p0: A, p2: B });
    expect(unit(next, 'u2').pos).toEqual({ p1: C });
    expect(findItem(next, 'g3')).toBeUndefined();
    expect(findItem(next, 'u3')).toBeUndefined();
  });

  it('moves the start of a span on, and drops spans that only covered the deleted phase', () => {
    const next = deletePhase(b, 'p1');
    expect(graphic(next, 'g1').from).toBe('p2');
    expect(graphic(next, 'g2')).toMatchObject({ from: 'p2', until: 'p2' });
    // u2 arrived in p1: it now arrives in p2.
    expect(unit(next, 'u2').pos).toEqual({ p2: C, p3: null });

    const firstOnly = addLabel(b, { id: 'l2', text: 'x', at: A, until: 'p0' });
    expect(findItem(deletePhase(firstOnly, 'p0'), 'l2')).toBeUndefined();
    const single = addLabel(b, { id: 'l3', text: 'x', at: A, from: 'p1', until: 'p1' });
    expect(findItem(deletePhase(single, 'p1'), 'l3')).toBeUndefined();
  });

  it('never deletes the only phase', () => {
    let one = b;
    for (const id of ['p3', 'p2', 'p1']) one = deletePhase(one, id);
    expect(phases(one)).toEqual(['p0']);
    expect(deletePhase(one, 'p0')).toBe(one);
    expect(deletePhase(b, 'nope')).toBe(b);
    expect(ids(one)).toEqual(['u1', 'k1']);
    expect(checkBoard(one)).toEqual([]);
  });
});

describe('adding items', () => {
  const b = base();

  it('adds a unit to the active talc from the first phase by default', () => {
    const next = addUnit(b, { id: 'n', sidc: ENEMY, at: C });
    expect(findItem(next, 'n')).toEqual({
      id: 'n',
      kind: 'unit',
      talc: 't1',
      sidc: ENEMY,
      designation: '',
      higher: '',
      note: '',
      pos: { p0: C },
    });
    expect(ids(next).at(-1)).toBe('n');
    const full = addUnit(b, {
      id: 'n',
      sidc: ENEMY,
      at: C,
      phase: 'p2',
      talc: 't2',
      designation: '3',
      higher: 'A Sqn',
      note: 'Reserve',
      mods: { quantity: '4' },
      orbat: 'n7',
    });
    expect(findItem(full, 'n')).toMatchObject({
      talc: 't2',
      pos: { p2: C },
      mods: { quantity: '4' },
      orbat: 'n7',
      higher: 'A Sqn',
    });
    expect(addUnit(b, { sidc: ENEMY, at: C }).items.at(-1)!.id).toMatch(/^i[a-z0-9]{10}$/);
    expect(addUnit(b, { id: 'u1', sidc: ENEMY, at: C })).toBe(b);
  });

  it('shows the talc a new item goes on', () => {
    const hidden = toggleTalc(toggleTalc(b, 't2', false), 't3', false);
    const next = addUnit(hidden, { id: 'n', sidc: ENEMY, at: C, talc: 't2' });
    expect(findTalc(next, 't2')!.on).toBe(true);
    expect(findTalc(next, 't3')!.on).toBe(false);
    expect(next.talcs[0]).toBe(hidden.talcs[0]);
    expect(addInk(hidden, { id: 'n', pts: [A, B] }).talcs).toBe(hidden.talcs);
  });

  it('adds graphics with the next free name', () => {
    let next = addGraphic(b, { id: 'n1', type: 'phase-line', pts: [A, B] });
    expect(graphic(b, 'g1').name).toBe('RED');
    expect(graphic(next, 'n1')).toEqual({
      id: 'n1',
      kind: 'graphic',
      talc: 't1',
      type: 'phase-line',
      name: 'BLUE',
      pts: [A, B],
    });
    next = addGraphic(next, {
      id: 'n2',
      type: 'objective',
      pts: [A, B, C],
      from: 'p1',
      until: 'p2',
      style: { colour: '#f00' },
      props: { depth: 2 },
    });
    expect(graphic(b, 'g2').name).toBe('FALCON');
    expect(graphic(next, 'n2')).toMatchObject({
      name: 'HAWK',
      from: 'p1',
      until: 'p2',
      style: { colour: '#f00' },
      props: { depth: 2 },
    });
    next = addGraphic(next, { id: 'n3', type: 'axis', pts: [A, B], name: 'CUSTOM' });
    expect(graphic(next, 'n3').name).toBe('CUSTOM');
    expect(nextGraphicName(next, 'axis')).toBe('KESTREL');
    expect(nextGraphicName(next, 'phase-line')).toBe('GREEN');
    // Start lines and boundaries draw from the same list of colours as phase lines.
    expect(nextGraphicName(next, 'boundary')).toBe('GREEN');
    expect(nextGraphicName(next, 'never-heard-of-it')).toBe('1');
  });

  it('falls back to numbers when the names run out', () => {
    let next = b;
    for (let i = 0; i < 4; i++) next = addGraphic(next, { type: 'axis', pts: [A, B] });
    expect(nextGraphicName(next, 'axis')).toBe('CURLEW');
    next = addGraphic(next, { type: 'axis', pts: [A, B] });
    expect(nextGraphicName(next, 'axis')).toBe('6');
    next = addGraphic(next, { type: 'axis', pts: [A, B] });
    expect(nextGraphicName(next, 'axis')).toBe('7');
  });

  it('adds ink and labels', () => {
    const inked = addInk(b, {
      id: 'n',
      pts: [A, B],
      pressure: [0.2, 0.8],
      colour: '#101012',
      width: 5,
      from: 'p1',
      until: 'p2',
      talc: 't4',
    });
    expect(findItem(inked, 'n')).toEqual({
      id: 'n',
      kind: 'ink',
      talc: 't4',
      pts: [A, B],
      pressure: [0.2, 0.8],
      colour: '#101012',
      width: 5,
      from: 'p1',
      until: 'p2',
    });
    expect(findItem(addInk(b, { id: 'n', pts: [A, B] }), 'n')).toEqual({
      id: 'n',
      kind: 'ink',
      talc: 't1',
      pts: [A, B],
    });
    const labelled = addLabel(b, { id: 'n', text: 'RV', at: B, size: 14, colour: '#000', rot: 30 });
    expect(findItem(labelled, 'n')).toEqual({
      id: 'n',
      kind: 'label',
      talc: 't1',
      text: 'RV',
      at: B,
      size: 14,
      colour: '#000',
      rot: 30,
    });
  });

  it('adds ready-made items of any kind', () => {
    const next = addItem(b, { id: 'x', kind: 'range-ring', talc: 't2', radii: [500] });
    expect(findItem(next, 'x')).toEqual({ id: 'x', kind: 'range-ring', talc: 't2', radii: [500] });
    expect(addItem(b, { id: 'g1', kind: 'range-ring' })).toBe(b);
  });
});

describe('changing items', () => {
  const b = base();

  it('updates each kind through its own helper, and only that kind', () => {
    expect(
      unit(updateUnit(b, 'u1', { sidc: ENEMY, designation: '9', note: 'n' }), 'u1'),
    ).toMatchObject({ sidc: ENEMY, designation: '9', note: 'n', pos: unit(b, 'u1').pos });
    expect(graphic(updateGraphic(b, 'g1', { type: 'boundary', name: 'X' }), 'g1')).toMatchObject({
      type: 'boundary',
      name: 'X',
    });
    expect(ink(updateInk(b, 'k1', { colour: '#2f62d9', width: 6 }), 'k1')).toMatchObject({
      colour: '#2f62d9',
      width: 6,
    });
    expect(label(updateLabel(b, 'l1', { text: 'DOP', rot: 10 }), 'l1')).toMatchObject({
      text: 'DOP',
      rot: 10,
    });
    expect(updateUnit(b, 'g1', { note: 'x' })).toBe(b);
    expect(updateGraphic(b, 'u1', { name: 'x' })).toBe(b);
    expect(updateInk(b, 'l1', { colour: 'x' })).toBe(b);
    expect(updateLabel(b, 'k1', { text: 'x' })).toBe(b);
    expect(updateUnit(b, 'nope', { note: 'x' })).toBe(b);
  });

  it('clears optional fields, protects id and kind, and leaves other items alone', () => {
    const cleared = updateGraphic(b, 'g2', { until: undefined });
    expect('until' in graphic(cleared, 'g2')).toBe(false);
    expect(shows(cleared, 'g2')).toEqual(['p1', 'p2', 'p3']);
    const sneaky = updateItem(b, 'u1', { id: 'other', kind: 'ink', custom: 7 });
    expect(findItem(sneaky, 'u1')).toMatchObject({ id: 'u1', kind: 'unit', custom: 7 });
    expect(sneaky.items[1]).toBe(b.items[1]);
    expect(sneaky.talcs).toBe(b.talcs);
  });

  it('shows the talc an item is moved to', () => {
    const hidden = toggleTalc(b, 't2', false);
    const next = updateUnit(hidden, 'u1', { talc: 't2' });
    expect(unit(next, 'u1').talc).toBe('t2');
    expect(findTalc(next, 't2')!.on).toBe(true);
  });

  it('moves a unit in one phase only', () => {
    const next = moveUnit(b, 'u1', 'p1', C);
    expect(where(next, 'u1')).toEqual([A, C, B, B]);
    expect(moveUnit(b, 'u1', 'nope', C)).toBe(b);
    expect(moveUnit(b, 'g1', 'p1', C)).toBe(b);
    expect(moveUnit(b, 'nope', 'p1', C)).toBe(b);
  });

  it('takes a unit off the board and brings it back', () => {
    const gone = unitLeaves(b, 'u1', 'p1');
    expect(where(gone, 'u1')).toEqual([A, null, B, B]);
    const back = unitReturns(unitLeaves(b, 'u1', 'p3'), 'u1', 'p3', C);
    expect(where(back, 'u1')).toEqual([A, A, B, B]);
    // u2 left in p3: bringing it back puts it where it last stood.
    expect(where(unitReturns(b, 'u2', 'p3', A), 'u2')).toEqual([null, C, C, C]);
    // Brought on before it ever stood anywhere: the fallback is used.
    expect(where(unitReturns(b, 'u2', 'p0', A), 'u2')).toEqual([A, C, C, null]);
    expect(unitLeaves(b, 'u1', 'nope')).toBe(b);
    expect(unitReturns(b, 'u1', 'nope', A)).toBe(b);
    expect(unitLeaves(b, 'g1', 'p1')).toBe(b);
  });

  it("undoes one phase's move", () => {
    const next = clearUnitMove(b, 'u1', 'p2');
    expect(unit(next, 'u1').pos).toEqual({ p0: A });
    expect(where(next, 'u1')).toEqual([A, A, A, A]);
    expect(clearUnitMove(next, 'u1', 'p0')).toBe(next);
    expect(clearUnitMove(b, 'u1', 'p1')).toBe(b);
    expect(where(clearUnitMove(b, 'u2', 'p3'), 'u2')).toEqual([null, C, C, C]);
  });

  it('reshapes graphics and ink', () => {
    expect(graphic(setItemPoints(b, 'g1', [A, B]), 'g1').pts).toEqual([A, B]);
    expect(ink(setItemPoints(b, 'k1', [C, A]), 'k1').pts).toEqual([C, A]);
    expect(setItemPoints(b, 'u1', [A])).toBe(b);
    const moved = moveVertex(b, 'g1', 1, C);
    expect(graphic(moved, 'g1').pts).toEqual([[0.02, 0], C, [0.02, 0.06]]);
    expect(moveVertex(b, 'g1', 3, C)).toBe(b);
    expect(moveVertex(b, 'g1', -1, C)).toBe(b);
    expect(moveVertex(b, 'k1', 0, C)).toBe(b);
  });

  it('drags items', () => {
    const g = translateItem(b, 'g1', 0.001, -0.002);
    expect(graphic(g, 'g1').pts[0]![0]).toBeCloseTo(0.021, 12);
    expect(graphic(g, 'g1').pts[2]![1]).toBeCloseTo(0.058, 12);
    expect(ink(translateItem(b, 'k1', 0.01, 0.01), 'k1').pts[0]![0]).toBeCloseTo(0.02, 12);
    expect(label(translateItem(b, 'l1', 0.01, 0), 'l1').at[0]).toBeCloseTo(0.02, 12);
    // A unit moves in the given phase only, from where it stands in that phase.
    const u = translateItem(b, 'u1', 0.001, 0.001, 'p1');
    expect(unit(u, 'u1').pos['p1']![0]).toBeCloseTo(0.011, 12);
    expect(where(u, 'u1')[0]).toEqual(A);
    expect(where(u, 'u1')[2]).toEqual(B);
    expect(translateItem(b, 'u1', 0.001, 0.001)).toBe(b);
    expect(translateItem(b, 'u2', 0.001, 0.001, 'p0')).toBe(b);
    expect(translateItem(b, 'nope', 1, 1)).toBe(b);
  });

  it('duplicates an item 260 m east and 160 m south by default', () => {
    const next = duplicateItem(b, 'u1', { id: 'copy' });
    const copy = unit(next, 'copy');
    expect(copy).toMatchObject({ sidc: FRIEND, designation: '1', talc: 't1' });
    expect(Object.keys(copy.pos)).toEqual(['p0', 'p2']);
    const [e, n] = toLocal(A, copy.pos['p0']!);
    expect(e).toBeCloseTo(260, 6);
    expect(n).toBeCloseTo(-160, 6);
    expect(distance(B, copy.pos['p2']!)).toBeCloseTo(Math.hypot(260, 160), 2);
    expect(ids(next).at(-1)).toBe('copy');
    expect(unit(duplicateItem(b, 'u2', { id: 'c2' }), 'c2').pos['p3']).toBeNull();

    const g = graphic(duplicateItem(b, 'g1', { id: 'c', east: 0, north: 1000 }), 'c');
    expect(toLocal(graphic(b, 'g1').pts[0]!, g.pts[0]!)[1]).toBeCloseTo(1000, 6);
    expect(g.name).toBe('RED');
    expect(ink(duplicateItem(b, 'k1', { id: 'c' }), 'c').pts).toHaveLength(3);
    expect(label(duplicateItem(b, 'l1', { id: 'c' }), 'c').text).toBe('FUP');
    expect(duplicateItem(b, 'u1').items.at(-1)!.id).toMatch(/^i[a-z0-9]{10}$/);
    expect(duplicateItem(b, 'nope')).toBe(b);
    expect(duplicateItem(b, 'u1', { id: 'g1' })).toBe(b);
  });

  it('deletes items', () => {
    expect(ids(deleteItem(b, 'g1'))).toEqual(['u1', 'u2', 'g2', 'k1', 'l1']);
    expect(ids(deleteItems(b, ['u1', 'l1', 'nope']))).toEqual(['u2', 'g1', 'g2', 'k1']);
    expect(deleteItem(b, 'nope')).toBe(b);
    expect(deleteItems(b, [])).toBe(b);
  });
});

describe('purity', () => {
  it('never changes the board it is given', () => {
    // base() is deep-frozen, so every test above already proves this op by op. This checks the
    // whole board once more against a copy taken beforehand.
    const b = base();
    const before = clone(b);
    deletePhase(b, 'p1');
    reorderPhase(b, 'p3', 0);
    deleteTalc(b, 't3');
    duplicateItem(b, 'u1');
    translateItem(b, 'g1', 1, 1);
    updateBoard(b, { title: 'x' });
    expect(b).toEqual(before);
  });
});

describe('graphic type registry', () => {
  it('has the five control measures the prototype drew, with its wording', () => {
    expect(BUILT_IN_GRAPHIC_TYPES.map((t) => t.type)).toEqual([
      'phase-line',
      'start-line',
      'boundary',
      'axis',
      'objective',
    ]);
    expect(graphicTypes().length).toBeGreaterThanOrEqual(5);
    expect(graphicType('phase-line')).toMatchObject({
      name: 'Phase line',
      geometry: 'line',
      minPoints: 2,
    });
    expect(graphicType('objective')).toMatchObject({
      name: 'Objective',
      geometry: 'area',
      minPoints: 3,
      smooth: true,
    });
    expect(graphicType('axis')!.description).toBe(
      'The general direction a unit moves and attacks along. It is a direction, not an exact route: the unit picks its way within it.',
    );
    expect(graphicType('boundary')!.style).toEqual({ dash: [14, 5, 3, 5] });
    expect(graphicType('nope')).toBeUndefined();
    expect(CHINAGRAPH.name).toBe('Chinagraph');
    expect(CHINAGRAPH.colours[0]).toEqual({ colour: '#c8372d', name: 'Red' });
  });

  it('labels graphics as the prototype did', () => {
    expect(graphicLabel({ type: 'phase-line', name: 'RED' })).toBe('PL RED');
    expect(graphicLabel({ type: 'start-line', name: '' })).toBe('SL');
    expect(graphicLabel({ type: 'start-line', name: 'ONE' })).toBe('SL ONE');
    expect(graphicLabel({ type: 'boundary', name: '' })).toBe('BDY');
    expect(graphicLabel({ type: 'boundary', name: '1 PL' })).toBe('1 PL');
    expect(graphicLabel({ type: 'axis', name: 'KESTREL' })).toBe('KESTREL');
    expect(graphicLabel({ type: 'objective', name: 'FALCON' })).toBe('OBJ FALCON');
    expect(graphicLabel({ type: 'unknown-type', name: 'X' })).toBe('X');
  });

  it('accepts new types from feature modules', () => {
    registerGraphicType({
      type: 'test-assembly-area',
      name: 'Assembly area',
      description: 'Where a unit gathers before an operation.',
      geometry: 'area',
      minPoints: 3,
      label: (name) => `AA ${name}`,
      names: ['OAK', 'ELM'],
    });
    expect(graphicType('test-assembly-area')?.name).toBe('Assembly area');
    expect(graphicLabel({ type: 'test-assembly-area', name: 'OAK' })).toBe('AA OAK');
    expect(graphicTypes().at(-1)!.type).toBe('test-assembly-area');
    const b = addGraphic(base(), { id: 'aa', type: 'test-assembly-area', pts: [A, B, C] });
    expect(graphic(b, 'aa').name).toBe('OAK');
    expect(nextGraphicName(b, 'test-assembly-area')).toBe('ELM');
  });
});
