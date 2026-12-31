// Which file on disk a board in the library belongs to. Boards live in the library, as they do
// in the browser; a link ties one to the .talc it was opened from or saved to, so Save knows
// where to write and the title bar can say when the file is behind.

import type { KeyValueStore } from '../../platform/index.js';

/** The file a board is linked to. Stored under `files/<board id>`. */
export interface FileLink {
  /** Full path of the file. */
  path: string;
  /** File name with its extension. */
  name: string;
  /** Fingerprint of the file as Talcmap last read or wrote it. */
  stamp: string;
  /** The board's `modified` time when it last matched the file. */
  modified: string;
}

const PREFIX = 'files/';

/** The link of a board, or null. */
export async function readLink(storage: KeyValueStore, boardId: string): Promise<FileLink | null> {
  return (await storage.get<FileLink>(PREFIX + boardId)) ?? null;
}

/** Links a board to a file. Any other board linked to that file is unlinked: one file, one board. */
export async function writeLink(
  storage: KeyValueStore,
  boardId: string,
  link: FileLink,
): Promise<void> {
  for (const row of await storage.list<FileLink>(PREFIX)) {
    if (row.value.path === link.path && row.key !== PREFIX + boardId) await storage.delete(row.key);
  }
  await storage.set(PREFIX + boardId, link);
}

/** Unlinks a board. Its file is left alone. */
export function removeLink(storage: KeyValueStore, boardId: string): Promise<void> {
  return storage.delete(PREFIX + boardId);
}

/** The board linked to a file, or null. */
export async function linkForPath(
  storage: KeyValueStore,
  path: string,
): Promise<{ boardId: string; link: FileLink } | null> {
  const row = (await storage.list<FileLink>(PREFIX)).find((r) => r.value.path === path);
  return row ? { boardId: row.key.slice(PREFIX.length), link: row.value } : null;
}

/** What to do with a file being opened. */
export type OpenDecision =
  /** Not seen before: add it to the library as a new board. */
  | 'add'
  /** The file is as Talcmap left it: show the board already in the library. */
  | 'show'
  /** The file changed elsewhere and the board here did not: take the file's version. */
  | 'replace'
  /** Both changed: keep the board here as it is and add the file as a new board. */
  | 'add-unlink';

/**
 * Decides how to open a file, so that neither the file's changes nor the user's are lost.
 * `link` is the link already held for this path, `fileStamp` the fingerprint of the file now,
 * `libraryModified` the `modified` time of the linked board in the library (null when it has
 * been deleted).
 */
export function decideOpen(input: {
  link: FileLink | null;
  fileStamp: string;
  libraryModified: string | null;
}): OpenDecision {
  const { link, fileStamp, libraryModified } = input;
  if (!link || libraryModified === null) return 'add';
  if (link.stamp === fileStamp) return 'show';
  return libraryModified === link.modified ? 'replace' : 'add-unlink';
}

/** The window's title. On a Mac the unsaved mark is the dot in the close button instead. */
export function windowTitle(input: {
  /** The open board's name, or null on the home screen. */
  board: string | null;
  /** Name of the linked file, when there is one. */
  file?: string | undefined;
  /** True when the board has changes its file does not have. */
  edited: boolean;
  mac: boolean;
}): string {
  if (input.board === null) return 'Talcmap';
  const name = input.file ? `${input.board} — ${input.file}` : input.board;
  if (input.mac) return name;
  return `${input.edited ? '• ' : ''}${name} · Talcmap`;
}
