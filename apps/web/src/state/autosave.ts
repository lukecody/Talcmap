// Autosave: a short while after each committed edit, the open board is written to the library.

import { effect } from '@preact/signals';
import type { Board } from '@talcmap/core';
import { committedBoard } from './board.js';
import type { Library } from './library.js';
import { saveState, screen } from './ui.js';

/** How long after an edit the board is saved, in milliseconds. */
export const AUTOSAVE_MS = 300;

/** A running autosave. */
export interface Autosave {
  /** Saves now if anything is waiting, and resolves when storage has it. */
  flush(): Promise<void>;
  /** Tells autosave that this board is already in storage as it is (just loaded or just saved). */
  mark(board: Board): void;
  /** Stops watching. */
  stop(): void;
}

/** Starts saving the open board to `library` whenever it changes while the editor is showing. */
export function startAutosave(library: Library, delay = AUTOSAVE_MS): Autosave {
  let saved: Board | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writing: Promise<void> = Promise.resolve();

  const write = (): Promise<void> => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const board = committedBoard.peek();
    if (board === saved || screen.peek() !== 'editor') return writing;
    saved = board;
    writing = writing
      .then(() => library.save(board, { preview: false }))
      .then(
        () => {
          if (committedBoard.peek() === board) saveState.value = 'saved';
        },
        () => {
          if (saved === board) saved = null;
          if (committedBoard.peek() === board) saveState.value = 'failed';
        },
      );
    return writing;
  };

  const stop = effect(() => {
    const board = committedBoard.value;
    if (screen.value !== 'editor' || board === saved) return;
    saveState.value = 'saving';
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => void write(), delay);
  });

  return {
    flush: () => write(),
    mark(board) {
      saved = board;
      saveState.value = 'saved';
    },
    stop() {
      if (timer !== null) clearTimeout(timer);
      stop();
    },
  };
}
