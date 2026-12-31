// Letter-based codes (APP-6B, MIL-STD-2525C: 15 characters) to number-based codes and back.
// The function-id table is generated (see scripts/build-symbol-table.mjs); the positional letters
// are in the same data, found by probing the MIT converter the generator uses.

import type { SymbolTable } from './table.js';

/** A converted code. */
export interface ConvertedSidc {
  /** The code in the other form. */
  sidc: string;
  /** False when the function id had no exact partner and a broader one was used. */
  exact: boolean;
}

/** Tidies a typed letter code: upper case, `*` as `-`, padded to 15 characters. */
export function normaliseLetterSidc(sidc: string): string {
  return String(sidc).trim().toUpperCase().replaceAll('*', '-').padEnd(15, '-').slice(0, 15);
}

/**
 * Converts a 15-character letter code to a 20-digit number code. Returns null when the table has
 * nothing for its coding scheme and battle dimension. When the exact function id is unknown the
 * nearest broader one is used and `exact` is false.
 */
export function letterToNumberSidc(letter: string, table: SymbolTable): ConvertedSidc | null {
  const code = normaliseLetterSidc(letter);
  if (!/^[A-Z][A-Z-]{14}$/.test(code)) return null;
  const { entities, identity, status, amplifier } = table.letters;
  const prefix = code[0]! + code[2]!;
  let id = code.slice(4, 10);
  let body = entities[prefix + id];
  let exact = body !== undefined;
  // Walk up the hierarchy: UCIZ-- then UCI--- then UC---- ...
  for (let cut = 5; body === undefined && cut >= 0; cut--) {
    if (id[cut] === '-') continue;
    id = id.slice(0, cut).padEnd(6, '-');
    body = entities[prefix + id];
    exact = false;
  }
  if (body === undefined) return null;
  const who = identity[code[1]!] ?? '01';
  const state = status[code[3]!] ?? '0';
  // Characters 11-12 carry headquarters / task force / dummy and the echelon or mobility. Tactical
  // graphics (scheme G) use them differently, so they are left alone there.
  const amp = code[0] === 'G' ? '000' : (amplifier[code.slice(10, 12)] ?? '000');
  const sidc = `10${who}${body.slice(0, 2)}${state}${amp}${body.slice(2)}`;
  return { sidc, exact };
}

const reverseCache = new WeakMap<SymbolTable, Map<string, string>>();
const invertCache = new WeakMap<SymbolTable, Record<string, Record<string, string>>>();

function reverseEntities(table: SymbolTable): Map<string, string> {
  let map = reverseCache.get(table);
  if (!map) {
    map = new Map();
    // Warfighting codes (scheme S) first, so they win where several letter ids share a number.
    const keys = Object.keys(table.letters.entities).sort(
      (a, b) => Number(b.startsWith('S')) - Number(a.startsWith('S')) || a.localeCompare(b),
    );
    for (const key of keys) {
      const body = table.letters.entities[key]!;
      if (!map.has(body)) map.set(body, key);
    }
    reverseCache.set(table, map);
  }
  return map;
}

function inverted(table: SymbolTable): Record<string, Record<string, string>> {
  let maps = invertCache.get(table);
  if (!maps) {
    const flip = (source: Record<string, string>): Record<string, string> => {
      const out: Record<string, string> = {};
      for (const [letter, digits] of Object.entries(source)) out[digits] ??= letter;
      return out;
    };
    maps = {
      identity: flip(table.letters.identity),
      status: flip(table.letters.status),
      amplifier: flip(table.letters.amplifier),
    };
    invertCache.set(table, maps);
  }
  return maps;
}

/**
 * Converts a 20-digit number code to a 15-character letter code, for older tools. Returns null
 * when the older editions have no symbol for it. Modifiers that the letter form cannot carry are
 * dropped and `exact` is false.
 */
export function numberToLetterSidc(sidc: string, table: SymbolTable): ConvertedSidc | null {
  const code = String(sidc).trim();
  if (!/^\d{20}/.test(code)) return null;
  const set = code.slice(4, 6);
  const tail = code.slice(10, 20);
  const reverse = reverseEntities(table);
  let key = reverse.get(set + tail);
  let exact = key !== undefined;
  if (key === undefined) {
    key = reverse.get(`${set}${code.slice(10, 16)}0000`);
    exact = false;
  }
  if (key === undefined) return null;
  const maps = inverted(table);
  const who = maps['identity']![code.slice(2, 4)] ?? maps['identity']![`0${code[3]}`] ?? 'U';
  const state = maps['status']![code[6]!] ?? 'P';
  const digits = code.slice(7, 10);
  let amp = digits === '000' ? '--' : maps['amplifier']![digits];
  if (amp === undefined) {
    amp = '--';
    exact = false;
  }
  const tailLetters = key[0] === 'G' ? '--' : amp;
  return { sidc: `${key[0]}${who}${key[1]}${state}${key.slice(2)}${tailLetters}---`, exact };
}
