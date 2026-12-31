// Brings older board files up to the current version.
//
// Version 1 (the prototype) differs from version 2 in three ways:
// - positions were metres on the invented Training Area, x east and y south from its north-west
//   corner; now they are WGS84 `[lon, lat]`, with the Training Area pinned to the equator;
// - phases were referred to by their place in the list; now each has an id;
// - units were described by side, arm and size; now they carry a symbol identification code, and
//   lines, axes and areas have become graphic types.

import { trainingAreaToLonLat } from '../basemaps/training-area.js';
import { roundLonLat } from '../geo/sphere.js';
import type { LonLat } from '../geo/types.js';
import type { Affiliation, Arm, Echelon } from '../symbols/descriptor.js';
import { descriptorToSidc, isAffiliation, isArm, isEchelon } from '../symbols/descriptor.js';
import { isoTime } from './create.js';
import { newId } from './ids.js';

/** Options for migration, so results can be made repeatable. */
export interface MigrateOptions {
  /** Id for a board that has none (version 1 boards never do). Random when absent. */
  id?: string;
  /** Time to stamp as `created` and `modified` on a board that has neither. Now when absent. */
  now?: Date | string;
}

/** A version 1 item, loosely: only the fields migration reads. */
export interface V1Item {
  id: string;
  kind: string;
  talc: string;
  [key: string]: unknown;
}

/** A version 1 board, loosely: only the fields migration reads. */
export interface V1Board {
  v?: 1;
  title?: string;
  sub?: string;
  active?: string;
  talcs: { id: string; name: string; on: boolean; [key: string]: unknown }[];
  phases: { name: string; note?: string; [key: string]: unknown }[];
  items: V1Item[];
  [key: string]: unknown;
}

/** The graphic type each version 1 line type became. */
const LINE_TYPES: Record<string, string> = {
  pl: 'phase-line',
  sl: 'start-line',
  bdy: 'boundary',
};

/**
 * True for a version 1 board: `v` is 1, or `v` is missing and it has the three lists a board
 * needs (the prototype opened such files too).
 */
export function isV1Board(raw: unknown): raw is V1Board {
  if (!isRecord(raw)) return false;
  if (raw['v'] !== 1 && raw['v'] !== undefined) return false;
  return Array.isArray(raw['items']) && Array.isArray(raw['talcs']) && Array.isArray(raw['phases']);
}

/** The id given to the version 1 phase at a position in the list: `p0`, `p1`... */
export function v1PhaseId(index: number): string {
  return `p${index}`;
}

/** Converts a version 1 position (area metres, y south) to WGS84, rounded to about a centimetre. */
export function v1PointToLonLat(p: readonly [number, number]): LonLat {
  return roundLonLat(trainingAreaToLonLat([p[0], p[1]]));
}

/**
 * Converts a version 1 board to version 2. The result is plain data that still needs validating:
 * `parseBoard` does both steps. Phase ids are `p0`, `p1`..., so apart from the board id and the
 * timestamps the same input always gives the same output. Fields version 1 did not define are
 * carried across untouched.
 */
export function migrateV1(v1: V1Board, options: MigrateOptions = {}): Record<string, unknown> {
  const at = isoTime(options.now);
  const phaseCount = v1.phases.length;
  const phaseRef = (index: unknown): string => {
    const n = Math.floor(Number(index)) || 0;
    return v1PhaseId(Math.max(0, Math.min(phaseCount - 1, n)));
  };
  const { v: _v, title, sub, active, talcs, phases, items, ...rest } = v1;
  return {
    ...rest,
    v: 2,
    id: typeof rest['id'] === 'string' && rest['id'] ? rest['id'] : (options.id ?? newId('b')),
    title: title ?? 'Untitled board',
    sub: sub ?? '',
    created: typeof rest['created'] === 'string' ? rest['created'] : at,
    modified: typeof rest['modified'] === 'string' ? rest['modified'] : at,
    basemap: { kind: 'training-area' },
    talcs: talcs.map((talc) => ({ ...talc })),
    active: active ?? talcs[0]?.id ?? '',
    phases: phases.map((phase, i) => ({ ...phase, id: v1PhaseId(i), note: phase.note ?? '' })),
    items: items.map((item) => migrateItem(item, phaseCount, phaseRef)),
  };
}

function migrateItem(
  item: V1Item,
  phaseCount: number,
  phaseRef: (index: unknown) => string,
): Record<string, unknown> {
  if (!isRecord(item)) return item;
  const points = (pts: unknown): LonLat[] =>
    Array.isArray(pts) ? pts.filter(isPair).map((p) => v1PointToLonLat(p)) : [];

  if (item.kind === 'unit') {
    const { a, fn, ech, hq, planned, des, higher, note, pos, ...rest } = item;
    const side: Affiliation = isAffiliation(a) ? a : 'F';
    const arm: Arm = isArm(fn) ? fn : 'inf';
    const size: Echelon | undefined = isEchelon(ech) ? ech : undefined;
    const sidc = descriptorToSidc({
      a: side,
      fn: arm,
      ...(size ? { ech: size } : {}),
      hq: !!hq,
      planned: !!planned,
    });
    const positions: Record<string, LonLat | null> = {};
    if (isRecord(pos)) {
      // Version 1 keyed positions by phase number. Keys past the last phase were never reached.
      for (const key of Object.keys(pos).sort((x, y) => Number(x) - Number(y))) {
        const n = Number(key);
        if (!Number.isInteger(n) || n < 0 || n >= phaseCount) continue;
        const p = pos[key];
        positions[v1PhaseId(n)] = isPair(p) ? v1PointToLonLat(p) : null;
      }
    }
    return {
      ...rest,
      kind: 'unit',
      sidc,
      designation: typeof des === 'string' ? des : '',
      higher: typeof higher === 'string' ? higher : '',
      note: typeof note === 'string' ? note : '',
      pos: positions,
    };
  }

  if (item.kind === 'line' || item.kind === 'axis' || item.kind === 'area') {
    const { kind, type, name, pts, from, color, ...rest } = item;
    const graphicType =
      kind === 'axis'
        ? 'axis'
        : kind === 'area'
          ? 'objective'
          : (LINE_TYPES[String(type)] ?? 'phase-line');
    return {
      ...rest,
      kind: 'graphic',
      type: graphicType,
      name: typeof name === 'string' ? name : '',
      pts: points(pts),
      from: phaseRef(from),
      ...(typeof color === 'string' ? { style: { colour: color } } : {}),
    };
  }

  if (item.kind === 'ink') {
    const { name, pts, from, color, ...rest } = item;
    return {
      ...rest,
      kind: 'ink',
      pts: points(pts),
      ...(typeof color === 'string' ? { colour: color } : {}),
      from: phaseRef(from),
      // Version 1 ink never showed a name; keep one only if somebody set it.
      ...(typeof name === 'string' && name ? { name } : {}),
    };
  }

  // A kind version 1 did not have: nothing to convert, so it passes through as an unknown item.
  return { ...item };
}

function isPair(v: unknown): v is [number, number] {
  return Array.isArray(v) && v.length >= 2 && typeof v[0] === 'number' && typeof v[1] === 'number';
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
