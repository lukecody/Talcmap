// What the unit tool will place next: a symbol code, set by picking, by describing it in words,
// from the symbol browser or from the symbol builder. State only; the panel is in tool.tsx.

import { signal } from '@preact/signals';
import type { Affiliation } from '@talcmap/core';
import {
  descriptorToSidc,
  resolveUnitDescription,
  setActiveTalc,
  sidcAffiliation,
  talcForAffiliation,
} from '@talcmap/core';
import { board, edit } from '../../state/board.js';
import { setTool } from '../../tools/registry.js';
import { symbolData, symbolStandard } from './symbols.js';

/** What the unit tool is set to. */
export interface PlacingState {
  /** The code of the symbol the next click places. */
  sidc: string;
  /** The description typed, if any. */
  text: string;
}

/** The unit the next click will place. */
export const placing = signal<PlacingState>({
  sidc: descriptorToSidc({ a: 'F', fn: 'mech', ech: 'pl' }),
  text: '',
});

/** Enemy symbols go on the enemy talc and friendly ones on own forces, when the board has them. */
function matchTalc(a: Affiliation | null): void {
  const talc = a ? talcForAffiliation(board.value, a) : null;
  if (talc) edit((b) => setActiveTalc(b, talc));
}

/** Sets the symbol to place, moving to the matching talc when the side changes. */
export function setPlacing(sidc: string, text = placing.value.text): void {
  const before = sidcAffiliation(placing.value.sidc);
  const after = sidcAffiliation(sidc);
  placing.value = { sidc, text };
  if (after !== before) matchTalc(after);
}

/** The code a description gives, building on the symbol being placed. */
export function describedSidc(text: string): ReturnType<typeof resolveUnitDescription> {
  return resolveUnitDescription(text, {
    base: placing.value.sidc,
    table: symbolData.value,
    standard: symbolStandard.value,
  });
}

/** Sets the symbol to place from a description typed in words. */
export function describePlacing(text: string): void {
  setPlacing(describedSidc(text).sidc, text);
}

/** Starts placing the unit a description names. Used by search. */
export function placeDescribed(text: string): void {
  describePlacing(text);
  matchTalc(sidcAffiliation(placing.value.sidc));
  setTool('unit');
}

/** Starts placing a symbol by its code. Used by the symbol browser and the symbol builder. */
export function placeSymbol(sidc: string): void {
  setPlacing(sidc, '');
  matchTalc(sidcAffiliation(sidc));
  setTool('unit');
}
