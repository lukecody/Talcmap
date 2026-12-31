// The board store: edits, previews, undo and redo, and the phase helpers.

import { addPhase, addUnit, deleteItem, deletePhase, moveUnit, seedBoard } from '@talcmap/core';
import type { UnitItem } from '@talcmap/core';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  board,
  canRedoEdit,
  canUndoEdit,
  cancelPreview,
  commitPreview,
  committedBoard,
  edit,
  loadBoard,
  preview,
  redoEdit,
  undoEdit,
} from '../src/state/board.js';
import { currentPhaseIndex, goPhase, play, setBrief, stepPhase } from '../src/state/phases.js';
import { brief, phaseId, playing, select, selectedId, selection, tween } from '../src/state/ui.js';

const firstUnit = (): UnitItem => board.value.items.find((i) => i.kind === 'unit') as UnitItem;

beforeEach(() => {
  setBrief(false);
  play(false);
  loadBoard(seedBoard());
});

describe('board store', () => {
  it('opens a board with a clean history at its first phase', () => {
    expect(board.value.title).toBe('Exercise IRON KESTREL');
    expect(phaseId.value).toBe(board.value.phases[0]!.id);
    expect(canUndoEdit.value).toBe(false);
    expect(canRedoEdit.value).toBe(false);
    expect(selection.value).toEqual([]);
  });

  it('records an edit as one undo step and stamps the board', () => {
    const before = board.value;
    const id = firstUnit().id;
    expect(edit((b) => deleteItem(b, id))).toBe(true);
    expect(board.value.items).toHaveLength(before.items.length - 1);
    expect(board.value.modified >= before.modified).toBe(true);
    expect(canUndoEdit.value).toBe(true);
    expect(undoEdit()).toBe(true);
    expect(board.value.items).toHaveLength(before.items.length);
    expect(canRedoEdit.value).toBe(true);
    expect(redoEdit()).toBe(true);
    expect(board.value.items).toHaveLength(before.items.length - 1);
    expect(redoEdit()).toBe(false);
  });

  it('ignores an edit that changes nothing', () => {
    expect(edit((b) => b)).toBe(false);
    expect(canUndoEdit.value).toBe(false);
    expect(undoEdit()).toBe(false);
  });

  it('merges edits that share a key into one undo step', () => {
    const id = firstUnit().id;
    for (const name of ['A', 'AB', 'ABC']) {
      edit(
        (b) => ({
          ...b,
          items: b.items.map((i) => (i.id === id ? { ...i, designation: name } : i)),
        }),
        { key: `${id}:designation` },
      );
    }
    expect(firstUnit().designation).toBe('ABC');
    undoEdit();
    expect(firstUnit().designation).not.toBe('ABC');
    expect(firstUnit().designation).not.toBe('AB');
    expect(canUndoEdit.value).toBe(false);
  });

  it('previews a drag without touching history, then commits it as one step', () => {
    const unit = firstUnit();
    const phase = board.value.phases[0]!.id;
    const start = unit.pos[phase]!;
    for (let step = 1; step <= 5; step++) {
      preview((b) => moveUnit(b, unit.id, phase, [start[0] + step * 0.001, start[1]]));
    }
    expect(firstUnit().pos[phase]![0]).toBeCloseTo(start[0] + 0.005, 9);
    expect(committedBoard.value.items.find((i) => i.id === unit.id)).toEqual(unit);
    expect(canUndoEdit.value).toBe(false);
    expect(commitPreview()).toBe(true);
    expect(canUndoEdit.value).toBe(true);
    undoEdit();
    expect(firstUnit().pos[phase]).toEqual(start);
    expect(canUndoEdit.value).toBe(false);
  });

  it('drops a cancelled preview', () => {
    const unit = firstUnit();
    const phase = board.value.phases[0]!.id;
    preview((b) => moveUnit(b, unit.id, phase, [0, 0]));
    expect(firstUnit().pos[phase]).toEqual([0, 0]);
    cancelPreview();
    expect(firstUnit()).toEqual(unit);
    expect(commitPreview()).toBe(false);
  });

  it('keeps the selection and the phase pointing at things that exist', () => {
    const id = firstUnit().id;
    select(id);
    expect(selectedId.value).toBe(id);
    edit((b) => deleteItem(b, id));
    expect(selection.value).toEqual([]);
    undoEdit();

    edit((b) => addPhase(b, { name: 'Reorg' }));
    const added = board.value.phases[board.value.phases.length - 1]!.id;
    goPhase(added, false);
    expect(phaseId.value).toBe(added);
    undoEdit();
    // The phase is gone again: the store falls back to the last one that is left.
    expect(board.value.phases.some((p) => p.id === phaseId.value)).toBe(true);
    expect(currentPhaseIndex()).toBe(board.value.phases.length - 1);

    goPhase(1, false);
    const second = phaseId.value;
    edit((b) => deletePhase(b, second));
    expect(board.value.phases.some((p) => p.id === phaseId.value)).toBe(true);
  });

  it('adds units through core ops', () => {
    const count = board.value.items.length;
    edit((b) =>
      addUnit(b, {
        sidc: firstUnit().sidc,
        at: [0.01, 0.01],
        phase: b.phases[0]!.id,
        talc: firstUnit().talc,
      }),
    );
    expect(board.value.items).toHaveLength(count + 1);
  });
});

describe('phases', () => {
  it('steps and clamps', () => {
    expect(currentPhaseIndex()).toBe(0);
    stepPhase(1, false);
    expect(currentPhaseIndex()).toBe(1);
    stepPhase(-5, false);
    expect(currentPhaseIndex()).toBe(0);
    goPhase(99, false);
    expect(currentPhaseIndex()).toBe(board.value.phases.length - 1);
    expect(tween.value).toBeNull();
  });

  it('starts a tween from the phase it leaves when animating', () => {
    const from = phaseId.value;
    goPhase(2);
    expect(phaseId.value).toBe(board.value.phases[2]!.id);
    expect(tween.value).toEqual({ from, t: 0 });
    // Jumping without animation ends it.
    goPhase(0, false);
    expect(tween.value).toBeNull();
  });

  it('plays from the start when at the end, and brief mode starts and stops playback', () => {
    goPhase(99, false);
    play(true);
    expect(playing.value).toBe(true);
    expect(currentPhaseIndex()).toBe(0);
    play(false);
    expect(playing.value).toBe(false);

    select(firstUnit().id);
    setBrief(true);
    expect(brief.value).toBe(true);
    expect(playing.value).toBe(true);
    expect(selection.value).toEqual([]);
    setBrief(false);
    expect(playing.value).toBe(false);
  });
});
