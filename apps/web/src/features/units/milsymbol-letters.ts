// The letter-code icon sets (APP-6B, MIL-STD-2525B and C), added to the engine the first time a
// board holds a 15-letter code. Loaded with a dynamic import, so it is a chunk of its own.

import { ms } from 'milsymbol-esm/engine';
import { app6b, std2525b, std2525c } from 'milsymbol-esm/letter-sets';

let added = false;

/** Teaches the drawing engine letter codes. Safe to call more than once. */
export function addLetterSets(): void {
  if (added) return;
  added = true;
  ms.addIcons(app6b);
  ms.addIcons(std2525b);
  ms.addIcons(std2525c);
}
