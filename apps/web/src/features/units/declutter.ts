// Balanced uses zoom to thin optional fields. All modes keep the unit ID
// as a separate caption when the underlying symbol uses the bare frame.
// Military and selected units retain the full set of amplifiers.

import type { SymbolSubject } from '../../overlay/index.js';

/** How much text is drawn around a symbol. */
export type LabelLevel = 'full' | 'named' | 'bare';

/** The zooms at which symbols thin out, in ground metres per screen pixel. */
export const DECLUTTER = {
  /** Up to here everything is drawn: names and every other amplifier. */
  full: 16,
  /** Above this scale only the designation is retained in Balanced mode. */
  named: 48,
  /** Symbols start to shrink here... */
  shrinkFrom: 16,
  /** ...and stop shrinking here... */
  shrinkTo: 128,
  /** ...at this fraction of their full size. */
  smallest: 0.62,
} as const;

/** What is drawn around a symbol when one screen pixel covers `metresPerPixel` of ground. */
export function labelLevel(metresPerPixel: number): LabelLevel {
  if (!(metresPerPixel > DECLUTTER.full)) return 'full';
  return metresPerPixel > DECLUTTER.named ? 'bare' : 'named';
}

/** The size multiplier for symbols at a zoom: 1 close in, easing down to `smallest` far out. */
export function symbolScale(metresPerPixel: number): number {
  if (!(metresPerPixel > DECLUTTER.shrinkFrom)) return 1;
  if (metresPerPixel >= DECLUTTER.shrinkTo) return DECLUTTER.smallest;
  const t =
    Math.log2(metresPerPixel / DECLUTTER.shrinkFrom) /
    Math.log2(DECLUTTER.shrinkTo / DECLUTTER.shrinkFrom);
  return 1 - t * (1 - DECLUTTER.smallest);
}

/**
 * The symbol to ask the source for at a label level. These are the three drawings a Talc Pack
 * carries for every unit (see io/pack.ts), so the viewer can declutter without drawing anything.
 */
export function shownSubject(unit: SymbolSubject, level: LabelLevel): SymbolSubject {
  if (level === 'full') return unit;
  if (level === 'named') {
    return unit.mods
      ? { sidc: unit.sidc, designation: unit.designation, higher: unit.higher }
      : unit;
  }
  return { sidc: unit.sidc, designation: '', higher: '' };
}
