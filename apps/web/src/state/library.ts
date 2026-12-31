// The board library: every board the user has on this device, kept in the platform's storage.
// Each board is stored whole under `boards/<id>`, with a small entry under `meta/<id>` so the home
// screen can list boards without loading them.

import { signal } from '@preact/signals';
import type { Board } from '@talcmap/core';
import { isoTime, newId, safeParseBoard, seedBoard } from '@talcmap/core';
import type { KeyValueStore } from '../platform/index.js';

/** What the home screen shows for a board. */
export interface LibraryEntry {
  /** Board id. */
  id: string;
  /** Board name. */
  title: string;
  /** Subtitle. */
  sub: string;
  /** When it was last changed, ISO 8601. */
  modified: string;
  /** How many items are on it. */
  items: number;
  /** How many phases it has. */
  phases: number;
  /** A small picture of the board as an image URL (a data URL), when one could be made. */
  preview?: string;
}

/** Makes the small picture for a board. Returns undefined when it cannot. */
export type PreviewRenderer = (board: Board) => Promise<string | undefined>;

/** The library. All methods go to storage; `entries` mirrors the list for the UI. */
export interface Library {
  /** Re-reads the list from storage, newest first. */
  refresh(): Promise<LibraryEntry[]>;
  /** Loads a board. Null when it is not there or no longer reads as a board. */
  load(id: string): Promise<Board | null>;
  /**
   * Stores a board, replacing the one with the same id. The small picture is redrawn unless
   * `preview` is false (autosave skips it: drawing one on every keystroke would be wasteful).
   */
  save(board: Board, options?: { preview?: boolean }): Promise<LibraryEntry>;
  /**
   * Adds a board from outside (a file, a link). If its id is already in the library it gets a new
   * one, so nothing is overwritten. Returns the board as stored.
   */
  add(board: Board): Promise<Board>;
  /** Removes a board and returns it, so the removal can be undone with `save`. */
  remove(id: string): Promise<Board | null>;
  /** Copies a board under a new id, named "... copy". */
  duplicate(id: string): Promise<Board | null>;
  /** Renames a board without opening it. */
  rename(id: string, title: string): Promise<void>;
  /** Adds the demo board on the very first run. Returns it then, null on later runs. */
  seedOnFirstRun(): Promise<Board | null>;
  /** Id of the board that was open last, or null. */
  lastOpened(): Promise<string | null>;
  /** Remembers which board is open (null for none). */
  setLastOpened(id: string | null): Promise<void>;
}

/** The boards in the library, newest first. Kept up to date by the library's own methods. */
export const entries = signal<LibraryEntry[]>([]);

const BOARD = 'boards/';
const META = 'meta/';
const LAST = 'app/last-board';
const SEEDED = 'app/seeded';

function entryOf(board: Board, preview?: string): LibraryEntry {
  const entry: LibraryEntry = {
    id: board.id,
    title: board.title,
    sub: board.sub,
    modified: board.modified,
    items: board.items.length,
    phases: board.phases.length,
  };
  if (preview) entry.preview = preview;
  return entry;
}

/** Creates a library over a key-value store. `previews` draws the small pictures, when given. */
export function createLibrary(storage: KeyValueStore, previews?: PreviewRenderer): Library {
  const refresh = async (): Promise<LibraryEntry[]> => {
    const list = (await storage.list<LibraryEntry>(META)).map((row) => row.value);
    list.sort((a, b) => (a.modified < b.modified ? 1 : a.modified > b.modified ? -1 : 0));
    entries.value = list;
    return list;
  };
  const load = async (id: string): Promise<Board | null> => {
    const raw = await storage.get<unknown>(BOARD + id);
    if (raw === undefined) return null;
    const parsed = safeParseBoard(raw);
    return parsed.ok ? parsed.board : null;
  };
  const save = async (board: Board, options: { preview?: boolean } = {}): Promise<LibraryEntry> => {
    let preview: string | undefined;
    if (options.preview !== false) {
      try {
        preview = await previews?.(board);
      } catch {
        preview = undefined;
      }
    }
    preview ??= (await storage.get<LibraryEntry>(META + board.id))?.preview;
    const entry = entryOf(board, preview);
    await storage.set(BOARD + board.id, board);
    await storage.set(META + board.id, entry);
    const rest = entries.value.filter((e) => e.id !== board.id);
    entries.value = [entry, ...rest].sort((a, b) =>
      a.modified < b.modified ? 1 : a.modified > b.modified ? -1 : 0,
    );
    return entry;
  };
  return {
    refresh,
    load,
    save,
    async add(board) {
      const taken = (await storage.get<unknown>(BOARD + board.id)) !== undefined;
      const stored = taken ? { ...board, id: newId('b') } : board;
      await save(stored);
      return stored;
    },
    async remove(id) {
      const board = await load(id);
      await storage.delete(BOARD + id);
      await storage.delete(META + id);
      entries.value = entries.value.filter((e) => e.id !== id);
      if ((await storage.get<string>(LAST)) === id) await storage.delete(LAST);
      return board;
    },
    async duplicate(id) {
      const board = await load(id);
      if (!board) return null;
      const at = isoTime();
      const copy: Board = {
        ...board,
        id: newId('b'),
        title: `${board.title} copy`,
        created: at,
        modified: at,
      };
      await save(copy);
      return copy;
    },
    async rename(id, title) {
      const board = await load(id);
      const name = title.trim();
      if (!board || !name || name === board.title) return;
      await save({ ...board, title: name, modified: isoTime() });
    },
    async seedOnFirstRun() {
      if (await storage.get<boolean>(SEEDED)) return null;
      await storage.set(SEEDED, true);
      if ((await storage.list<unknown>(META)).length) return null;
      const demo = seedBoard();
      await save(demo);
      return demo;
    },
    async lastOpened() {
      return (await storage.get<string>(LAST)) ?? null;
    },
    async setLastOpened(id) {
      if (id === null) await storage.delete(LAST);
      else await storage.set(LAST, id);
    },
  };
}
