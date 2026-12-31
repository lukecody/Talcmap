import { describe, expect, it } from 'vitest';
import {
  COALESCE_MS,
  canRedo,
  canUndo,
  commit,
  createBoard,
  createHistory,
  redo,
  renameTalc,
  undo,
  updateBoard,
} from '../src/index.js';
import { FIXED } from './helpers.js';

describe('history', () => {
  it('starts with nothing to undo or redo', () => {
    const h = createHistory('a');
    expect(h.present).toBe('a');
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it('undoes and redoes in order', () => {
    let h = createHistory('a');
    h = commit(h, 'b');
    h = commit(h, 'c');
    expect(h.present).toBe('c');
    expect(h.past).toEqual(['a', 'b']);
    h = undo(h);
    expect(h.present).toBe('b');
    expect(canRedo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe('a');
    expect(canUndo(h)).toBe(false);
    h = redo(h);
    expect(h.present).toBe('b');
    h = redo(h);
    expect(h.present).toBe('c');
    expect(canRedo(h)).toBe(false);
    expect(h.past).toEqual(['a', 'b']);
  });

  it('drops the redo list when a new change is made', () => {
    let h = commit(commit(createHistory('a'), 'b'), 'c');
    h = undo(h);
    h = commit(h, 'd');
    expect(h.present).toBe('d');
    expect(h.past).toEqual(['a', 'b']);
    expect(canRedo(h)).toBe(false);
  });

  it('ignores a commit that changes nothing', () => {
    const h = commit(createHistory('a'), 'b');
    expect(commit(h, 'b')).toBe(h);
  });

  it('does not change the history it is given', () => {
    const h = Object.freeze(commit(createHistory('a'), 'b'));
    Object.freeze(h.past);
    Object.freeze(h.future);
    expect(() => undo(h)).not.toThrow();
    expect(() => redo(undo(h))).not.toThrow();
    expect(() => commit(h, 'c')).not.toThrow();
    expect(h.present).toBe('b');
  });

  it('keeps at most the limit of undo steps', () => {
    let h = createHistory(0, 3);
    for (let i = 1; i <= 10; i++) h = commit(h, i);
    expect(h.past).toEqual([7, 8, 9]);
    expect(h.present).toBe(10);
    expect(createHistory('a').limit).toBe(120);
  });

  it('merges quick changes with the same key into one undo step', () => {
    let h = createHistory('');
    h = commit(h, 'R', { key: 'g1.name', at: 1000 });
    h = commit(h, 'RE', { key: 'g1.name', at: 1400 });
    h = commit(h, 'RED', { key: 'g1.name', at: 1800 });
    expect(h.past).toEqual(['']);
    expect(undo(h).present).toBe('');
    // A different key, a long pause or no key starts a new step.
    h = commit(h, 'RED!', { key: 'g1.note', at: 1900 });
    expect(h.past).toEqual(['', 'RED']);
    h = commit(h, 'RED!!', { key: 'g1.note', at: 1900 + COALESCE_MS });
    expect(h.past).toHaveLength(3);
    h = commit(h, 'x', { at: 5000 });
    h = commit(h, 'y', { at: 5001 });
    expect(h.past).toHaveLength(5);
  });

  it('does not merge across an undo', () => {
    let h = createHistory('');
    h = commit(h, 'a', { key: 'k', at: 1000 });
    h = commit(h, 'ab', { key: 'k', at: 1100 });
    h = undo(h);
    h = commit(h, 'c', { key: 'k', at: 1200 });
    expect(h.past).toEqual(['']);
    expect(h.present).toBe('c');
    h = redo(undo(h));
    h = commit(h, 'cd', { key: 'k', at: 1300 });
    expect(h.past).toEqual(['', 'c']);
  });

  it('works with boards and shares them, not copies', () => {
    const a = createBoard(FIXED);
    const b = renameTalc(a, 't1', 'Blue');
    const c = updateBoard(b, { title: 'Plan' });
    let h = commit(commit(createHistory(a), b), c);
    h = undo(h);
    expect(h.present).toBe(b);
    h = undo(h);
    expect(h.present).toBe(a);
    expect(redo(redo(h)).present).toBe(c);
  });
});
