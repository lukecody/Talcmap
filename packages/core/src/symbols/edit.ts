// Pure functions that change one part of a number-based symbol code, and that list the choices
// for a part. The symbol builder and the inspector are made of these.

import type { Affiliation } from './descriptor.js';
import { AFFILIATIONS } from './descriptor.js';
import type { ExplainOptions } from './explain-sidc.js';
import { sizeName } from './explain-sidc.js';
import { letterToNumberSidc } from './letters.js';
import type { SidcFields, SidcPartId } from './positions.js';
import {
  AMPLIFIERS,
  CONTEXTS,
  HQ_VALUES,
  IDENTITIES,
  NO_AMPLIFIER,
  STATUSES,
  SYMBOL_SETS,
  VERSIONS,
  identityValue,
  isEditionE,
  isLetterSidc,
  isNumberSidc,
  joinSidc,
  splitSidc,
  symbolSetValue,
} from './positions.js';
import { ROW_FLAGS, inStandard, isDrawn, rowName, symbolTable } from './table.js';

/** The code Talcmap starts a new symbol from: a friendly land unit with nothing else set. */
export const BLANK_SIDC = '10031000000000000000';

/**
 * Any code as a number-based code: a number code is returned as it is, a letter code is converted
 * (which needs the symbol table). Null when it cannot be done.
 */
export function toNumberSidc(sidc: string, options: ExplainOptions = {}): string | null {
  const code = String(sidc).trim().replace(/\s+/g, '');
  if (isNumberSidc(code)) return code;
  const table = options.table === undefined ? symbolTable() : options.table;
  if (!table || !isLetterSidc(code.padEnd(15, '-'))) return null;
  return letterToNumberSidc(code, table)?.sidc ?? null;
}

/** The parts to make a code from. Anything left out takes the usual value. */
export interface SidcSpec {
  /** Version digits. Defaults to `10`. */
  version?: string;
  /** Context digit. Defaults to `0`, reality. */
  context?: string;
  /** Standard identity digit. Defaults to `3`, friend. */
  identity?: string;
  /** Symbol set digits. Defaults to `10`, land unit. */
  symbolSet?: string;
  /** Status digit. Defaults to `0`, present. */
  status?: string;
  /** Headquarters, task force and dummy digit. Defaults to `0`. */
  hq?: string;
  /** Echelon or mobility digits. Defaults to `00`. */
  amplifier?: string;
  /** Entity digits. Defaults to `000000`. */
  entity?: string;
  /** First modifier. Defaults to `00`. */
  modifier1?: string;
  /** Second modifier. Defaults to `00`. */
  modifier2?: string;
}

/** Makes a 20-digit code from its parts. Parts of the wrong length are padded or cut to fit. */
export function makeSidc(spec: SidcSpec = {}): string {
  const fit = (value: string | undefined, length: number, fallback: string): string =>
    (value ?? fallback).replace(/\D/g, '').padStart(length, '0').slice(-length);
  return (
    fit(spec.version, 2, '10') +
    fit(spec.context, 1, '0') +
    fit(spec.identity, 1, '3') +
    fit(spec.symbolSet, 2, '10') +
    fit(spec.status, 1, '0') +
    fit(spec.hq, 1, '0') +
    fit(spec.amplifier, 2, '00') +
    fit(spec.entity, 6, '000000') +
    fit(spec.modifier1, 2, '00') +
    fit(spec.modifier2, 2, '00')
  );
}

/** Drops marks the symbol set cannot carry: a size on a ship, a staff on a tank. */
function tidy(fields: SidcFields): SidcFields {
  const set = symbolSetValue(fields.symbolSet);
  if (!set) return fields;
  const next = { ...fields };
  const kind = AMPLIFIERS.find((a) => a.code === fields.amplifier)?.kind;
  if (fields.amplifier !== '00' && kind !== set.amplifier) next.amplifier = '00';
  // A feint or dummy can be shown on anything with a frame; the staff and bracket need a unit.
  if (!set.hq) next.hq = Number(fields.hq) & 1 && set.domain !== 'none' ? '1' : '0';
  return next;
}

/**
 * Sets one part of a code and returns the new code. The code must be number-based (see
 * {@link toNumberSidc}); anything else is returned unchanged. Changing the symbol set clears the
 * entity and the modifiers, which belong to the old set, and any mark the new set cannot carry.
 */
export function setSidcPart(sidc: string, part: SidcPartId, code: string): string {
  const fields = splitSidc(sidc);
  if (!fields) return sidc;
  const layout = { version: 2, context: 1, identity: 1, symbolSet: 2, status: 1, hq: 1, amplifier: 2, entity: 6, modifier1: 2, modifier2: 2 }[part]; // prettier-ignore
  const digits = String(code).replace(/\D/g, '');
  if (digits.length !== layout) return sidc;
  if (fields[part] === digits) return sidc;
  let next: SidcFields = { ...fields, [part]: digits };
  if (part === 'symbolSet') {
    next = tidy({ ...next, entity: '000000', modifier1: '00', modifier2: '00' });
  }
  return joinSidc(next);
}

/** What to put in a code when a symbol is picked from the table. */
export interface SymbolChoice {
  /** Symbol set digits. */
  set: string;
  /** Entity digits. */
  entity: string;
  /** First modifier, when the choice is a recipe. */
  m1?: string;
  /** Second modifier, when the choice is a recipe. */
  m2?: string;
}

/**
 * Makes a code show a symbol picked from the table: sets the symbol set, the entity and both
 * modifiers, keeps whose side it is on and its status, and keeps the size and headquarters marks
 * where the new symbol set can carry them.
 */
export function setSidcSymbol(sidc: string, choice: SymbolChoice): string {
  const fields = splitSidc(sidc) ?? splitSidc(BLANK_SIDC)!;
  return joinSidc(
    tidy({
      ...fields,
      symbolSet: choice.set,
      entity: choice.entity,
      modifier1: choice.m1 ?? '00',
      modifier2: choice.m2 ?? '00',
    }),
  );
}

/** The headquarters, task force and dummy marks of a code. */
export interface SidcFlags {
  /** True for a headquarters. */
  hq: boolean;
  /** True for a task force. */
  taskForce: boolean;
  /** True for a feint or dummy. */
  dummy: boolean;
}

/** Reads the headquarters, task force and dummy marks. All false for text that is not a code. */
export function sidcFlags(sidc: string): SidcFlags {
  const digit = Number(splitSidc(sidc)?.hq ?? 0);
  return { dummy: (digit & 1) !== 0, hq: (digit & 2) !== 0, taskForce: (digit & 4) !== 0 };
}

/** Sets any of the headquarters, task force and dummy marks, leaving the others as they are. */
export function setSidcFlags(sidc: string, flags: Partial<SidcFlags>): string {
  const now = { ...sidcFlags(sidc), ...flags };
  const digit = (now.dummy ? 1 : 0) + (now.hq ? 2 : 0) + (now.taskForce ? 4 : 0);
  return setSidcPart(sidc, 'hq', String(digit));
}

/** Which of the four frame shapes a code is drawn in, or null for text that is not a code. */
export function sidcAffiliation(sidc: string): Affiliation | null {
  const fields = splitSidc(sidc);
  return fields ? (identityValue(fields.identity)?.affiliation ?? null) : null;
}

/** Sets the side to plain friendly, enemy, neutral or unknown. */
export function setSidcAffiliation(sidc: string, affiliation: Affiliation): string {
  return setSidcPart(sidc, 'identity', AFFILIATIONS[affiliation].identity);
}

/** One choice for a part of a code. */
export interface SidcOption {
  /** The digits. */
  code: string;
  /** What to call it. */
  name: string;
  /** A short second line: the mark drawn, or the group it belongs to. */
  hint?: string;
  /** Depth in a hierarchy (entities only): 0, 1 or 2. */
  level?: number;
  /** False for a heading that cannot be chosen itself. */
  selectable?: boolean;
}

/**
 * The choices for one part of a code, given the rest of it: only the echelons a unit can carry,
 * only the entities and modifiers of its symbol set that can be drawn. Entities and modifiers
 * need the symbol table and come back empty without it.
 */
export function sidcOptions(
  sidc: string,
  part: SidcPartId,
  options: ExplainOptions = {},
): SidcOption[] {
  const fields = splitSidc(sidc);
  if (!fields) return [];
  const standard = options.standard ?? 'APP6';
  const table = options.table === undefined ? symbolTable() : options.table;
  const set = symbolSetValue(fields.symbolSet);
  const us = (value: { name: string; us?: string }): string =>
    standard === '2525' && value.us ? value.us : value.name;
  switch (part) {
    case 'version':
      return VERSIONS.map((v) => ({ code: v.code, name: v.name }));
    case 'context':
      return CONTEXTS.map((v) => ({ code: v.code, name: v.name }));
    case 'identity':
      return IDENTITIES.map((v) => ({
        code: v.code,
        name:
          fields.context === '1' && v.code === '5'
            ? 'Joker'
            : fields.context === '1' && v.code === '6'
              ? 'Faker'
              : v.name,
        hint: v.title,
      }));
    case 'symbolSet':
      return SYMBOL_SETS.filter(
        (v) => standard === '2525' || v.code !== '60' || fields.symbolSet === '60',
      ).map((v) => ({ code: v.code, name: us(v) }));
    case 'status':
      return STATUSES.map((v) => ({ code: v.code, name: us(v) }));
    case 'hq':
      return HQ_VALUES.filter(
        (v) => set?.hq !== false || v.code === '0' || (v.code === '1' && set.domain !== 'none'),
      ).map((v) => ({ code: v.code, name: us(v) }));
    case 'amplifier': {
      const kind = set?.amplifier ?? 'echelon';
      const list = AMPLIFIERS.filter((v) => v.kind === kind).map((v) => {
        const size = v.kind === 'echelon' ? sizeName(fields.entity, v.code, standard) : '';
        const option: SidcOption = {
          code: v.code,
          name: size ? size.charAt(0).toUpperCase() + size.slice(1) : us(v),
        };
        if (v.mark) option.hint = v.mark;
        return option;
      });
      return [
        { code: NO_AMPLIFIER.code, name: kind === 'echelon' ? 'No size mark' : 'None' },
        ...list,
      ];
    }
    case 'entity': {
      const rows = table?.set(fields.symbolSet)?.entities ?? [];
      const e = isEditionE(fields.version);
      return rows
        .filter((row) => row.code !== '000000')
        .map((row) => ({
          code: row.code,
          name: rowName(row, standard, e),
          level: row.level,
          selectable:
            row.code === fields.entity ||
            ((isDrawn(row, standard) || (e && (row.flags & ROW_FLAGS.drawnE) !== 0)) &&
              (e || inStandard(row, standard))),
        }))
        .filter((option, i, all) => {
          // Keep a heading only when something under it can be chosen.
          if (option.selectable) return true;
          const prefix = option.code.slice(0, option.level === 0 ? 2 : 4);
          return all.some(
            (o) => o !== option && o.selectable && o.code.startsWith(prefix) && i < all.indexOf(o),
          );
        });
    }
    case 'modifier1':
    case 'modifier2': {
      const sector = part === 'modifier1' ? 1 : 2;
      const rows =
        (sector === 1
          ? table?.set(fields.symbolSet)?.modifiers1
          : table?.set(fields.symbolSet)?.modifiers2) ?? [];
      const e = isEditionE(fields.version);
      const list = rows
        .filter(
          (row) =>
            row.code === fields[part] ||
            ((isDrawn(row, standard) || (e && (row.flags & ROW_FLAGS.drawnE) !== 0)) &&
              (e || inStandard(row, standard))),
        )
        .map((row) => ({ code: row.code, name: rowName(row, standard, e) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return [{ code: '00', name: 'None' }, ...list];
    }
  }
}
