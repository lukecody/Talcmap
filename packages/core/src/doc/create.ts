// Making a new, empty board.

import { newId } from './ids.js';
import type { Basemap, Board } from './types.js';

/** Options for {@link createBoard}. Everything has a default. */
export interface CreateBoardOptions {
  /** Board id. Random when absent. */
  id?: string;
  /** Board name. */
  title?: string;
  /** Subtitle. */
  sub?: string;
  /** The map to draw over. The Training Area when absent. */
  basemap?: Basemap;
  /** Creation time. Now when absent. */
  now?: Date | string;
  /** Talc names, bottom first. */
  talcs?: readonly string[];
  /** Phase names, in order. */
  phases?: readonly string[];
}

/** Talcs a new board starts with. The names matter: new marks are sorted onto them by name. */
export const DEFAULT_TALCS: readonly string[] = [
  'Own forces',
  'Enemy',
  'Control measures',
  'Chinagraph',
];

/** Turns a Date or a string into an ISO 8601 string, defaulting to the present moment. */
export function isoTime(now?: Date | string): string {
  if (typeof now === 'string') return now;
  return (now ?? new Date()).toISOString();
}

/**
 * A new board with no items. Talcs get the ids `t1`, `t2`... and phases `p0`, `p1`..., so apart
 * from the board id and the timestamps the result is the same every time.
 */
export function createBoard(options: CreateBoardOptions = {}): Board {
  const at = isoTime(options.now);
  const talcNames = options.talcs?.length ? options.talcs : DEFAULT_TALCS;
  const phaseNames = options.phases?.length ? options.phases : ['Phase 0'];
  return {
    v: 2,
    id: options.id ?? newId('b'),
    title: options.title ?? 'Untitled board',
    sub: options.sub ?? '',
    created: at,
    modified: at,
    basemap: options.basemap ?? { kind: 'training-area' },
    talcs: talcNames.map((name, i) => ({ id: `t${i + 1}`, name, on: true })),
    active: 't1',
    phases: phaseNames.map((name, i) => ({ id: `p${i}`, name, note: '' })),
    items: [],
  };
}
