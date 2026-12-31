// Reading and writing board files.

import type { MigrateOptions } from './migrate.js';
import { isV1Board, migrateV1 } from './migrate.js';
import { BoardSchema } from './schema.js';
import type { Board } from './types.js';
import { BOARD_VERSION } from './types.js';

/** File extension of a board file. */
export const BOARD_FILE_EXTENSION = '.talc';

/** Why a board could not be read. */
export type BoardParseCode = 'not-json' | 'not-a-board' | 'newer-version' | 'invalid';

/** One thing wrong with a board file. */
export interface BoardParseIssue {
  /** Where, as a path such as `items[3].sidc`. Empty for the board itself. */
  path: string;
  /** What is wrong. */
  message: string;
}

/** Thrown by {@link parseBoard} when the input is not a board this version can read. */
export class BoardParseError extends Error {
  /** The broad reason. */
  readonly code: BoardParseCode;
  /** Each fault found, for `invalid` boards. */
  readonly issues: readonly BoardParseIssue[];

  constructor(code: BoardParseCode, message: string, issues: readonly BoardParseIssue[] = []) {
    super(message);
    this.name = 'BoardParseError';
    this.code = code;
    this.issues = issues;
  }
}

/** The result of {@link safeParseBoard}. */
export type BoardParseResult = { ok: true; board: Board } | { ok: false; error: BoardParseError };

/**
 * Reads a board from JSON text or from an already-parsed value, and returns a valid version 2
 * board. Version 1 boards are migrated on the way in.
 *
 * It is strict about what this version understands and relaxed about everything else: unknown
 * fields, unknown item kinds, unknown graphic types and unknown basemap kinds are kept exactly as
 * they are and never cause an error. Missing text fields are filled with empty strings, and
 * `active` is pointed at the first talc if it names one that does not exist.
 *
 * Throws {@link BoardParseError} when the input is not JSON, is not a board, is missing or
 * mistypes something this version needs, or comes from a newer format version. The input is never
 * changed.
 */
export function parseBoard(input: unknown, options: MigrateOptions = {}): Board {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input) as unknown;
    } catch {
      throw new BoardParseError('not-json', 'This is not a board file: it is not valid JSON.');
    }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new BoardParseError('not-a-board', 'This is not a board file.');
  }
  const version = (raw as Record<string, unknown>)['v'];
  if (typeof version === 'number' && version > BOARD_VERSION) {
    throw new BoardParseError(
      'newer-version',
      `This board was made by a newer version of Talcmap (format ${version}). Update Talcmap to open it.`,
    );
  }
  if (isV1Board(raw)) raw = migrateV1(raw, options);
  else if (version !== BOARD_VERSION) {
    throw new BoardParseError('not-a-board', 'This is not a board file.');
  }

  const result = BoardSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: formatPath(issue.path),
      message: issue.message,
    }));
    const first = issues[0];
    const where = first?.path ? ` at ${first.path}` : '';
    const more = issues.length > 1 ? ` (and ${issues.length - 1} more)` : '';
    throw new BoardParseError(
      'invalid',
      `This board file has a fault${where}: ${first?.message ?? 'unknown'}${more}.`,
      issues,
    );
  }
  const board: Board = result.data;
  if (!board.talcs.some((talc) => talc.id === board.active)) board.active = board.talcs[0]!.id;
  return board;
}

/** Like {@link parseBoard}, but returns the error instead of throwing it. */
export function safeParseBoard(input: unknown, options: MigrateOptions = {}): BoardParseResult {
  try {
    return { ok: true, board: parseBoard(input, options) };
  } catch (error) {
    if (error instanceof BoardParseError) return { ok: false, error };
    throw error;
  }
}

/**
 * Writes a board as JSON text. `space` indents it for people to read (1 or 2 suits files);
 * leave it out for the shortest text (links, storage). A board is plain JSON, so this is
 * `JSON.stringify` and nothing more: everything on the board, known or not, is written.
 */
export function serialiseBoard(board: Board, space?: number): string {
  return JSON.stringify(board, null, space);
}

/** One loose end found by {@link checkBoard}. */
export interface BoardWarning {
  /** Id of the item, talc or phase concerned, when there is one. */
  id?: string;
  /** What is wrong, in plain words. */
  message: string;
}

/**
 * Looks for loose ends that are valid but probably mistakes: duplicate ids, items on talcs that do
 * not exist, references to phases that do not exist, units with no position, graphics with too
 * few points. A board with warnings still loads and saves; this is a lint, mainly for tools that
 * write boards. An empty list means the board is tidy.
 */
export function checkBoard(board: Board): BoardWarning[] {
  const warnings: BoardWarning[] = [];
  const talcs = new Set<string>();
  for (const talc of board.talcs) {
    if (talcs.has(talc.id)) warnings.push({ id: talc.id, message: 'Two talcs share this id.' });
    talcs.add(talc.id);
  }
  const phases = new Set<string>();
  for (const phase of board.phases) {
    if (phases.has(phase.id)) warnings.push({ id: phase.id, message: 'Two phases share this id.' });
    phases.add(phase.id);
  }
  const items = new Set<string>();
  for (const item of board.items) {
    const warn = (message: string): number => warnings.push({ id: item.id, message });
    if (items.has(item.id)) warn('Two items share this id.');
    items.add(item.id);
    if (typeof item.talc === 'string' && !talcs.has(item.talc)) {
      warn(`It is on a talc that does not exist (${item.talc}).`);
    }
    if (item.kind === 'unit') {
      const pos = item.pos as Record<string, unknown>;
      for (const key of Object.keys(pos)) {
        if (!phases.has(key)) warn(`It has a position for a phase that does not exist (${key}).`);
      }
      if (!Object.values(pos).some((p) => p !== null)) warn('It is never on the board.');
    }
    for (const field of ['from', 'until'] as const) {
      const ref = (item as Record<string, unknown>)[field];
      if (typeof ref === 'string' && !phases.has(ref) && item.kind !== 'unit') {
        warn(`Its "${field}" names a phase that does not exist (${ref}).`);
      }
    }
    if ((item.kind === 'graphic' || item.kind === 'ink') && Array.isArray(item.pts)) {
      if (item.pts.length < 2) warn('It has fewer than two points.');
    }
  }
  return warnings;
}

function formatPath(path: readonly PropertyKey[]): string {
  let out = '';
  for (const part of path) {
    if (typeof part === 'number') out += `[${part}]`;
    else out += (out ? '.' : '') + String(part);
  }
  return out;
}
