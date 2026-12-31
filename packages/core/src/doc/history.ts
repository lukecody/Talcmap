// Undo and redo. Boards are never changed in place, so history is just a list of earlier boards.

/** An undo/redo history. Treat it as immutable: every function returns a new one. */
export interface History<T> {
  /** Earlier states, oldest first. */
  past: readonly T[];
  /** The current state. */
  present: T;
  /** Undone states, next redo first. */
  future: readonly T[];
  /** The most undo steps kept. */
  limit: number;
  /** Key of the last change, for merging runs of small edits. */
  lastKey: string | null;
  /** When the last change was made, in milliseconds. */
  lastAt: number;
}

/** Options for {@link commit}. */
export interface CommitOptions {
  /**
   * Names the edit, for example the item id plus the field. Changes with the same key made within
   * {@link COALESCE_MS} of each other count as one undo step, so typing a name is undone at once.
   */
  key?: string;
  /** The time of the change in milliseconds. `Date.now()` when absent. */
  at?: number;
}

/** How close together two same-key changes must be to merge into one undo step, in milliseconds. */
export const COALESCE_MS = 1500;

/** Starts a history at the given state. */
export function createHistory<T>(present: T, limit = 120): History<T> {
  return { past: [], present, future: [], limit, lastKey: null, lastAt: 0 };
}

/** Records a new state. Returns the same history when the state has not changed. */
export function commit<T>(history: History<T>, next: T, options: CommitOptions = {}): History<T> {
  if (next === history.present) return history;
  const at = options.at ?? Date.now();
  const key = options.key ?? null;
  const merge = key !== null && key === history.lastKey && at - history.lastAt < COALESCE_MS;
  const past = merge ? history.past : [...history.past, history.present].slice(-history.limit);
  return { ...history, past, present: next, future: [], lastKey: key, lastAt: at };
}

/** True when there is something to undo. */
export function canUndo<T>(history: History<T>): boolean {
  return history.past.length > 0;
}

/** True when there is something to redo. */
export function canRedo<T>(history: History<T>): boolean {
  return history.future.length > 0;
}

/** Steps back one state. Returns the same history when there is nothing to undo. */
export function undo<T>(history: History<T>): History<T> {
  const previous = history.past[history.past.length - 1];
  if (history.past.length === 0) return history;
  return {
    ...history,
    past: history.past.slice(0, -1),
    present: previous as T,
    future: [history.present, ...history.future],
    lastKey: null,
  };
}

/** Steps forward one state. Returns the same history when there is nothing to redo. */
export function redo<T>(history: History<T>): History<T> {
  if (history.future.length === 0) return history;
  return {
    ...history,
    past: [...history.past, history.present],
    present: history.future[0] as T,
    future: history.future.slice(1),
    lastKey: null,
  };
}
