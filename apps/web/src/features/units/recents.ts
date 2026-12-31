// The symbols used lately and the ones starred, kept on the device. A symbol is remembered by
// what it is (symbol set, entity, modifiers), not by side or size, so one entry serves all four.

import { signal } from '@preact/signals';
import type { SymbolChoice } from '@talcmap/core';
import { BLANK_SIDC, setSidcSymbol, splitSidc } from '@talcmap/core';
import { platform } from '../../platform/index.js';

const RECENTS = 'symbols/recents';
const FAVOURITES = 'symbols/favourites';
const MOST = 12;

/** Symbols placed lately, newest first, as `set:entity:m1:m2`. */
export const recentSymbols = signal<string[]>([]);

/** Starred symbols, in the order they were starred, as `set:entity:m1:m2`. */
export const favouriteSymbols = signal<string[]>([]);

/** What a code shows, as a key: `10:121100:00:00`. Null when it is not a number code. */
export function symbolRef(sidc: string): string | null {
  const f = splitSidc(sidc);
  return f ? `${f.symbolSet}:${f.entity}:${f.modifier1}:${f.modifier2}` : null;
}

/** The key for a choice from the table. */
export function choiceRef(choice: SymbolChoice): string {
  return `${choice.set}:${choice.entity}:${choice.m1 ?? '00'}:${choice.m2 ?? '00'}`;
}

/** A key back as a choice, or null when it is not one. */
export function refChoice(ref: string): SymbolChoice | null {
  const match = /^(\d{2}):(\d{6}):(\d{2}):(\d{2})$/.exec(ref);
  return match ? { set: match[1]!, entity: match[2]!, m1: match[3]!, m2: match[4]! } : null;
}

/** The code for a remembered symbol, on the side and with the marks of `base` where they fit. */
export function refSidc(ref: string, base = BLANK_SIDC): string | null {
  const choice = refChoice(ref);
  return choice ? setSidcSymbol(base, choice) : null;
}

function save(key: string, list: string[]): void {
  try {
    void platform()
      .storage.set(key, list)
      .catch(() => undefined);
  } catch {
    // No platform yet (a test): the lists live in memory only.
  }
}

let loading: Promise<void> | undefined;

/** Reads the saved lists. Runs once; later calls return the same promise. */
export function loadSymbolLists(): Promise<void> {
  loading ??= (async () => {
    try {
      const storage = platform().storage;
      const clean = (value: unknown): string[] =>
        Array.isArray(value) ? value.filter((v): v is string => refChoice(String(v)) !== null) : [];
      const [recents, favourites] = await Promise.all([
        storage.get<unknown>(RECENTS),
        storage.get<unknown>(FAVOURITES),
      ]);
      // Anything used before the lists arrived stays in front.
      recentSymbols.value = [...new Set([...recentSymbols.value, ...clean(recents)])].slice(
        0,
        MOST,
      );
      favouriteSymbols.value = [...new Set([...favouriteSymbols.value, ...clean(favourites)])];
    } catch {
      // Storage is unavailable: start empty.
    }
  })();
  return loading;
}

/** Remembers that a symbol was used. */
export function noteRecent(sidc: string): void {
  const ref = symbolRef(sidc);
  if (!ref) return;
  recentSymbols.value = [ref, ...recentSymbols.value.filter((r) => r !== ref)].slice(0, MOST);
  save(RECENTS, recentSymbols.value);
}

/** Stars a symbol, or takes the star off. */
export function toggleFavourite(ref: string): void {
  const list = favouriteSymbols.value;
  favouriteSymbols.value = list.includes(ref) ? list.filter((r) => r !== ref) : [...list, ref];
  save(FAVOURITES, favouriteSymbols.value);
}
