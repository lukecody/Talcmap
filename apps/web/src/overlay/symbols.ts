// Where unit symbol drawings come from. The editor draws them with milsymbol through core; a Talc
// Pack carries them ready-drawn, so the viewer does not need milsymbol at all. The overlay only
// ever asks a SymbolSource.

import type { UnitItem } from '@talcmap/core';

/** A drawn unit symbol at the standard size. */
export interface SymbolImage {
  /** A complete `<svg>` element as text. */
  svg: string;
  /** Width in pixels. */
  width: number;
  /** Height in pixels. */
  height: number;
  /** The point of the drawing that sits on the unit's map position, from its top-left corner. */
  ax: number;
  /** As `ax`, vertically. */
  ay: number;
}

/** What a symbol is drawn from. A board `UnitItem` fits. */
export type SymbolSubject = Pick<UnitItem, 'sidc' | 'designation' | 'higher' | 'mods'>;

/** Gives the drawing for a unit. Must be cheap to call every frame: cache. */
export type SymbolSource = (unit: SymbolSubject) => SymbolImage;

/** milsymbol size the overlay draws at: a friendly frame is 45 px wide, as in the prototype. */
export const SYMBOL_SIZE = 30;

/** Identifies a drawing: two units with the same key look the same. */
export function symbolKey(unit: SymbolSubject): string {
  const mods = unit.mods && Object.keys(unit.mods).length ? JSON.stringify(unit.mods) : '';
  return `${unit.sidc}|${unit.designation ?? ''}|${unit.higher ?? ''}|${mods}`;
}

/** Wraps a drawing function with a cache, so each distinct symbol is drawn once. */
export function cachedSymbols(draw: SymbolSource, limit = 4000): SymbolSource {
  const cache = new Map<string, SymbolImage>();
  return (unit) => {
    const key = symbolKey(unit);
    let image = cache.get(key);
    if (!image) {
      if (cache.size >= limit) cache.clear();
      image = draw(unit);
      cache.set(key, image);
    }
    return image;
  };
}

/** A grey box, for when a pack has no drawing for a symbol. */
export const MISSING_SYMBOL: SymbolImage = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" width="45" height="30" viewBox="0 0 45 30"><rect x="1" y="1" width="43" height="28" fill="#e8e8eb" stroke="#101012" stroke-width="2"/></svg>',
  width: 45,
  height: 30,
  ax: 22.5,
  ay: 15,
};

/** A source that looks drawings up in a table made earlier (a Talc Pack's). */
export function tableSymbols(table: Readonly<Record<string, SymbolImage>>): SymbolSource {
  return (unit) => table[symbolKey(unit)] ?? MISSING_SYMBOL;
}

/**
 * A symbol's markup resized to fit a square box of `box` pixels, for panels and lists. Symbols
 * are vector, so this stays sharp. Never enlarges beyond `maxScale` times the drawn size.
 */
export function fitSymbol(image: SymbolImage, box: number, maxScale = 4): string {
  const scale = Math.min(box / image.width, box / image.height, maxScale);
  return image.svg
    .replace(/ width="[\d.]+"/, ` width="${(image.width * scale).toFixed(1)}"`)
    .replace(/ height="[\d.]+"/, ` height="${(image.height * scale).toFixed(1)}"`);
}
