// Where unit symbol drawings come from. The editor installs a source that draws with milsymbol
// (features/units); the Talc Pack viewer installs a table of drawings made when the pack was
// exported. Everything that shows a symbol asks here, so nothing else depends on milsymbol.

import { signal } from '@preact/signals';
import type { ExplainableUnit, UnitExplanation } from '@talcmap/core';
import type { SymbolSource, SymbolSubject } from '../overlay/index.js';
import { MISSING_SYMBOL, fitSymbol } from '../overlay/index.js';

/** The current source of unit symbol drawings. */
export const symbolSource = signal<SymbolSource>(() => MISSING_SYMBOL);

/**
 * A symbol as SVG text scaled to fit a square box of `box` pixels, for panels and lists.
 * `labels` adds the designation, higher formation and other text amplifiers around the frame.
 */
export function symbolSvg(
  sidc: string,
  box: number,
  labels: { designation?: string; higher?: string; mods?: Record<string, unknown> } = {},
): string {
  const subject: SymbolSubject = {
    sidc,
    designation: labels.designation ?? '',
    higher: labels.higher ?? '',
    ...(labels.mods ? { mods: labels.mods } : {}),
  };
  return fitSymbol(symbolSource.value(subject), box);
}

/** Says what a unit's symbol means, part by part. */
export type SymbolExplainer = (unit: ExplainableUnit) => UnitExplanation;

const unexplained: SymbolExplainer = (unit) => ({
  title: 'Symbol',
  parts: [],
  sidc: unit.sidc,
  letterSidc: null,
  simple: false,
  does: '',
});

/**
 * The current source of symbol explanations. The editor installs one that reads the full symbol
 * table in the chosen standard (features/units); the Talc Pack viewer installs the explanations
 * written into the pack, so it carries neither the table nor the code that reads it.
 */
export const symbolExplainer = signal<SymbolExplainer>(unexplained);

/** The plain-English reading of a unit's symbol. */
export function explainSymbol(unit: ExplainableUnit): UnitExplanation {
  return symbolExplainer.value(unit);
}

/** What a symbol code is, in a few words: `Enemy tank troop`. */
export function symbolTitle(sidc: string): string {
  return symbolExplainer.value({ sidc }).title;
}

/** An explainer that looks explanations up by code in a table made earlier (a Talc Pack's). */
export function tableExplainer(table: Readonly<Record<string, UnitExplanation>>): SymbolExplainer {
  return (unit) => {
    const found = table[unit.sidc];
    if (!found) return unexplained(unit);
    if (!unit.designation) return found;
    // The pack explains each code once; a unit's own name is the one part that differs.
    const name = {
      key: 'Right',
      value: unit.designation,
      meaning: 'Its own name (unique designation).',
    };
    return { ...found, parts: [...found.parts, name] };
  };
}

/** What {@link prepareSymbols} runs. The editor sets it to load the symbol table. */
export const symbolPreparer = signal<() => Promise<unknown>>(() => Promise.resolve());

/**
 * Resolves once the explainer has everything it will ever load, so that what is written into an
 * export is the full explanation. Never rejects.
 */
export function prepareSymbols(): Promise<void> {
  return symbolPreparer
    .value()
    .then(() => undefined)
    .catch(() => undefined);
}
