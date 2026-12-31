import { describe, expect, it } from 'vitest';
import {
  checkBoard,
  createBoard,
  deleteItem,
  parseBoard,
  reorderPhase,
  seedBoard,
  serialiseBoard,
  toggleTalc,
} from '@talcmap/core';
import { examples, studySet } from '../src/features/planning/examples.js';
import {
  addFormation,
  assign,
  matrix,
  orderOfBattle,
  obsoleteTasks,
  taskText,
  parentsFor,
  phaseTime,
  planRows,
  removeFormation,
  renameFormation,
  routeCard,
  routeLines,
  setTask,
  utcMinute,
} from '../src/features/planning/model.js';
import { board, edit, loadBoard, undoEdit } from '../src/state/board.js';

describe('order of battle', () => {
  it('excludes descendants and the selected row from the parent picker', () => {
    const doc = examples[0]!.make();
    const rows = planRows(doc, String);
    expect(rows.map((r) => [r.name, r.depth])).toEqual([
      ['Control', 0],
      ['Walkers', 1],
      ['First aid', 1],
    ]);
    expect(parentsFor(rows, rows[0]!)).toEqual([]);
    expect(parentsFor(rows, rows[1]!).map((r) => r.name)).toEqual(['Control', 'First aid']);
    expect(assign(doc, 'unit:lead', 'unit:pair')).toBe(doc);
    expect(assign(doc, 'unit:lead', 'unit:lead')).toBe(doc);
    expect(assign(doc, 'unit:lead', 'unit:missing')).toBe(doc);
  });

  it('promotes a removed formation’s children, preserving tasks and undo', () => {
    let doc = addFormation(examples[0]!.make(), 'Section');
    const id = orderOfBattle(doc)!.groups[0]!.id;
    doc = renameFormation(doc, id, 'Team');
    doc = assign(doc, id, 'unit:lead');
    doc = assign(doc, 'unit:pair', id);
    doc = setTask(doc, id, 'p1', 'Check in');
    loadBoard(doc);
    expect(edit((b) => removeFormation(b, id))).toBe(true);
    expect(matrix(board.value)?.tasks[id]).toBeUndefined();
    expect(matrix(board.value)?.tasks['unit:pair']?.p1).toBe('Record each leg');
    expect(orderOfBattle(board.value)?.parents['unit:pair']).toBe('unit:lead');
    expect(undoEdit()).toBe(true);
    expect(board.value).toEqual(doc);
  });

  it('keeps units reachable after a parent disappears or on reading an imported cycle', () => {
    const doc = examples[0]!.make();
    expect(planRows(deleteItem(doc, 'lead'), String).map((r) => r.parent)).toEqual(['', '']);
    const org = orderOfBattle(doc)!;
    const cycle = {
      ...doc,
      orbat: { ...org, parents: { ...org.parents, 'unit:lead': 'unit:pair' } },
    };
    const rows = planRows(cycle, String);
    expect(rows).toHaveLength(3);
    expect(rows[0]?.parent).toBe('');
    expect(rows[1]?.parent).toBe(rows[0]?.id);
  });

  it('leaves unfamiliar formats untouched and carries extra fields forward', () => {
    const newer = { ...createBoard(), orbat: { version: 2 }, sync: { next: [] } };
    expect(addFormation(newer, 'Mine')).toBe(newer);
    expect(setTask(newer, 'id', 'p0', 'hello')).toBe(newer);
    const doc = {
      ...createBoard(),
      orbat: { version: 1, groups: [], parents: {}, future: true },
      sync: { version: 1, tasks: {}, future: true },
    };
    const next = setTask(addFormation(doc, 'Mine'), 'id', 'p0', 'hello');
    expect(next.orbat).toMatchObject({ future: true });
    expect(next.sync).toMatchObject({ future: true });
  });
});

describe('sync matrix', () => {
  it('keeps tasks with their phases across reorders and round trips', () => {
    const original = examples[0]!.make();
    const changed = reorderPhase(setTask(original, 'unit:pair', 'p1', 'Log distance'), 'p1', 2);
    const restored = parseBoard(serialiseBoard(changed));
    const phase = restored.phases[2]!;
    expect(phase.name).toBe('Walk');
    expect(matrix(restored)?.tasks['unit:pair']?.[phase.id]).toBe('Log distance');
    expect(
      matrix(setTask(restored, 'unit:pair', 'p1', ''))?.tasks['unit:pair']?.p1,
    ).toBeUndefined();
    expect(matrix(original)?.tasks['unit:pair']?.p1).toBe('Record each leg');
  });
  it('can remove tasks from deleted units and phases and keeps live cells', () => {
    const original = examples[0]!.make();
    const doc = setTask(deleteItem(original, 'pair'), 'unit:lead', 'old phase', 'Expired');
    const { count, clean } = obsoleteTasks(doc, planRows(doc, String));
    expect(count).toBe(4);
    expect(matrix(clean)?.tasks['unit:pair']).toBeUndefined();
    expect(taskText(matrix(clean)!, 'unit:lead', 'p0')).toBe('Take the register');
    expect(taskText(matrix(clean)!, 'unit:lead', 'constructor')).toBe('');
    expect(obsoleteTasks(clean, planRows(clean, String)).clean).toBe(clean);
    expect(matrix(doc)?.tasks['unit:pair']?.p1).toBe('Record each leg');
  });
  it('displays UTC across midnight and relative times before H-hour is set', () => {
    expect(phaseTime('2026-01-01T00:15:00Z', -30)).toBe('2025-12-31 23:45Z');
    expect(utcMinute('2026-06-01T10:30:00+02:00')).toBe('2026-06-01T08:30');
    expect(phaseTime(undefined, 20)).toBe('H+20 min');
    expect(phaseTime(undefined, 0)).toBe('H');
    expect(phaseTime('unknown', -5)).toBe('H-5 min');
    expect(phaseTime(undefined, undefined)).toBe('Unscheduled');
  });
});

describe('route cards', () => {
  it('handles repeated vertices, elapsed time and non-positive speed', () => {
    const rows = routeCard(
      [
        [0, 0],
        [0.01, 0],
        [0.01, 0],
        [0.01, 0.01],
      ],
      5,
    );
    expect(rows[0]).toMatchObject({ bearing: null, minutes: 0, total: 0 });
    expect(rows[1]?.bearing).toBeCloseTo(90);
    expect(rows[2]).toMatchObject({ bearing: null, metres: 0 });
    expect(rows[3]?.total).toBeCloseTo(2224, -1);
    expect(rows[3]?.minutes).toBeCloseTo(26.7, 1);
    expect(routeCard([[1, 2]], 0)).toEqual([]);
    expect(routeCard([[1, 2]], NaN)).toEqual([]);
  });
  it('includes the example line and excludes closed graphics', () => {
    expect(routeLines(examples[0]!.make()).map((l) => l.name)).toEqual(['WILLOW']);
    expect(routeLines(seedBoard()).map((l) => l.type)).not.toContain('objective');
  });
});

describe('practice boards', () => {
  it('makes independent valid offline documents', () => {
    for (const sample of examples) {
      const doc = sample.make();
      expect(doc.title).toBe(sample.title);
      expect(doc.basemap.kind).toBe('training-area');
      expect(checkBoard(parseBoard(serialiseBoard(doc)))).toEqual([]);
      expect(sample.make().id).not.toBe(doc.id);
    }
  });
  it('includes visible symbol types once, with an introductory set for blank boards', () => {
    const doc = seedBoard();
    const cards = studySet(doc);
    expect(cards.sample).toBe(false);
    expect(new Set(cards.codes).size).toBe(cards.codes.length);
    expect(studySet(toggleTalc(doc, 't2', false)).codes.length).toBeLessThan(cards.codes.length);
    expect(studySet(createBoard()).codes).toHaveLength(8);
  });
});
