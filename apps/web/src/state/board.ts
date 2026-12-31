// The board store: one board, its undo history and a scratch copy for edits in progress.
// Boards are never changed in place. Every edit goes through `edit` (or `preview` then
// `commitPreview` for a drag), which records one undo step using core's history helpers.

import { batch, computed, signal } from '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import type { Board, History } from '@talcmap/core';
import {
  canRedo,
  canUndo,
  commit,
  createBoard,
  createHistory,
  findItem,
  findPhase,
  isoTime,
  redo,
  undo,
} from '@talcmap/core';
import { phaseId, selection, tween } from './ui.js';

const history = signal<History<Board>>(createHistory(createBoard({ id: 'empty' })));
const scratch = signal<Board | null>(null);

/** The board as it should be drawn: the edit in progress if there is one, else the saved state. */
export const board: ReadonlySignal<Board> = computed(() => scratch.value ?? history.value.present);

/** The board as last committed (what undo history and autosave see). */
export const committedBoard: ReadonlySignal<Board> = computed(() => history.value.present);

/** True when there is something to undo. */
export const canUndoEdit: ReadonlySignal<boolean> = computed(() => canUndo(history.value));

/** True when there is something to redo. */
export const canRedoEdit: ReadonlySignal<boolean> = computed(() => canRedo(history.value));

/** Keeps the selection and the current phase pointing at things that still exist. */
function settle(next: Board, previous: Board): void {
  const kept = selection.value.filter((id) => findItem(next, id));
  if (kept.length !== selection.value.length) selection.value = kept;
  if (!findPhase(next, phaseId.value)) {
    const was = previous.phases.findIndex((p) => p.id === phaseId.value);
    const index = Math.max(0, Math.min(next.phases.length - 1, was));
    phaseId.value = next.phases[index]!.id;
    tween.value = null;
  }
}

/** Opens a board: a fresh history, nothing selected, the first phase showing. */
export function loadBoard(next: Board): void {
  batch(() => {
    scratch.value = null;
    history.value = createHistory(next);
    selection.value = [];
    tween.value = null;
    phaseId.value = next.phases[0]!.id;
  });
}

/** Options for {@link edit}. */
export interface EditOptions {
  /**
   * Names the edit (item id plus field, say). Edits with the same key made within 1.5 s merge into
   * one undo step, so typing a name is undone at once.
   */
  key?: string;
}

/**
 * Applies an edit and records it as one undo step. `change` gets the committed board and returns
 * the new one (use core's ops). Returns false when nothing changed.
 */
export function edit(change: (board: Board) => Board, options: EditOptions = {}): boolean {
  const before = history.value.present;
  const next = change(before);
  if (next === before) return false;
  batch(() => {
    scratch.value = null;
    const stamped = { ...next, modified: isoTime() };
    history.value = commit(history.value, stamped, options.key ? { key: options.key } : {});
    settle(stamped, before);
  });
  return true;
}

/**
 * Shows an edit without recording it, for the middle of a drag. `change` always gets the
 * committed board, so call it with the whole movement so far. Finish with {@link commitPreview}
 * or {@link cancelPreview}.
 */
export function preview(change: (board: Board) => Board): void {
  const next = change(history.value.present);
  scratch.value = next === history.value.present ? null : next;
}

/** Records the edit being previewed as one undo step. Returns false when there was none. */
export function commitPreview(): boolean {
  const next = scratch.value;
  if (!next) return false;
  return edit(() => next);
}

/** Drops the edit being previewed. */
export function cancelPreview(): void {
  scratch.value = null;
}

/**
 * Changes the board without recording an undo step and without touching `modified`, for things
 * that are not edits: the saved map view. Autosave still writes it. Returns false when nothing
 * changed.
 */
export function amend(change: (board: Board) => Board): boolean {
  const before = history.value.present;
  const next = change(before);
  if (next === before) return false;
  history.value = { ...history.value, present: next };
  return true;
}

/** Steps back one edit. Returns false when there is nothing to undo. */
export function undoEdit(): boolean {
  if (!canUndo(history.value)) return false;
  batch(() => {
    const before = history.value.present;
    scratch.value = null;
    history.value = undo(history.value);
    settle(history.value.present, before);
  });
  return true;
}

/** Steps forward one edit. Returns false when there is nothing to redo. */
export function redoEdit(): boolean {
  if (!canRedo(history.value)) return false;
  batch(() => {
    const before = history.value.present;
    scratch.value = null;
    history.value = redo(history.value);
    settle(history.value.present, before);
  });
  return true;
}
