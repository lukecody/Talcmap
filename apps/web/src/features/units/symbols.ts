// The editor's symbol source and explainer: draws with milsymbol through core and explains with
// the full symbol table, both in the standard chosen in settings. This is the only module in the
// app that pulls milsymbol or the table in; the Talc Pack viewer loads neither.

import { computed, effect, signal } from '@preact/signals';
import type { SymbolStandard, SymbolTable, UnitDescriptor } from '@talcmap/core';
import {
  descriptorToSidc,
  explainUnit,
  isNumberSidc,
  loadSymbolTable,
  renderSymbol,
  renderUnitSymbol,
} from '@talcmap/core';
import type { SymbolImage, SymbolSource } from '../../overlay/index.js';
import { MISSING_SYMBOL, SYMBOL_SIZE, cachedSymbols } from '../../overlay/index.js';
import { registerSetting, setSetting, setting } from '../../state/settings.js';
import { symbolExplainer, symbolPreparer, symbolSource, symbolSvg } from '../../state/symbols.js';

registerSetting({
  key: 'symbols.standard',
  label: 'Symbol standard',
  description: 'APP-6 is NATO’s; MIL-STD-2525 is the American one. Shapes and names follow it.',
  default: 'APP6',
  ui: {
    kind: 'choice',
    options: [
      { value: 'APP6', label: 'APP-6' },
      { value: '2525', label: 'MIL-STD-2525' },
    ],
  },
});

/** The standard symbols are drawn and named in. */
export const symbolStandard = computed<SymbolStandard>(() =>
  setting<string>('symbols.standard').value === '2525' ? '2525' : 'APP6',
);

/** Chooses the standard and saves the choice. */
export function setSymbolStandard(standard: SymbolStandard): void {
  setSetting('symbols.standard', standard);
}

/** True once the letter-code icon sets have been added to the drawing engine. */
const lettersReady = signal(false);
let lettersLoading: Promise<void> | undefined;

function loadLetterSets(): void {
  lettersLoading ??= import('./milsymbol-letters.js')
    .then((letters) => {
      letters.addLetterSets();
      lettersReady.value = true;
    })
    .catch(() => {
      lettersLoading = undefined;
    });
}

/** The full symbol table once it has loaded, otherwise null. A signal: reading it subscribes. */
export const symbolData = signal<SymbolTable | null>(null);

/** Loads the full symbol table (once) and resolves to it. */
export function ensureSymbolTable(): Promise<SymbolTable> {
  return loadSymbolTable().then((table) => {
    symbolData.value = table;
    return table;
  });
}

const sources = new Map<string, SymbolSource>();

/** The milsymbol-backed source for a standard. One cache per standard. */
export function milsymbolSource(standard: SymbolStandard): SymbolSource {
  let source = sources.get(standard);
  if (!source) {
    const cached = cachedSymbols((unit) => {
      try {
        const drawn = renderUnitSymbol(unit, { size: SYMBOL_SIZE, standard });
        return {
          svg: drawn.svg,
          width: drawn.width,
          height: drawn.height,
          ax: drawn.anchor.x,
          ay: drawn.anchor.y,
        };
      } catch {
        return MISSING_SYMBOL;
      }
    });
    source = (unit) => {
      // A letter code cannot be drawn until its icon sets arrive; they are fetched on first need
      // and the source is then replaced, which redraws everything.
      if (!lettersReady.peek() && !isNumberSidc(unit.sidc)) {
        loadLetterSets();
        return MISSING_SYMBOL;
      }
      return cached(unit);
    };
    sources.set(standard, source);
  }
  return source;
}

effect(() => {
  const source = milsymbolSource(symbolStandard.value);
  // A new function each time the letter sets arrive, so views that read the signal redraw.
  symbolSource.value = lettersReady.value ? (unit) => source(unit) : source;
});

effect(() => {
  const standard = symbolStandard.value;
  const table = symbolData.value;
  symbolExplainer.value = (unit) => explainUnit(unit, { standard, table });
});

symbolPreparer.value = ensureSymbolTable;

// The table is a chunk of its own, fetched once the editor has drawn.
if (typeof window !== 'undefined') {
  const load = (): void => void ensureSymbolTable().catch(() => undefined);
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(load);
  else setTimeout(load, 150);
}

/** A symbol for a simple unit described by side, arm and size, scaled to fit a box. */
export function descriptorSvg(d: UnitDescriptor, box: number): string {
  return symbolSvg(descriptorToSidc(d), box);
}

/**
 * One symbol drawn large on its own, for the symbol builder and for saving as a picture. `cx`
 * and `cy` are where the middle of the frame is, which stays put as marks are added around it.
 */
export function largeSymbol(
  sidc: string,
  size: number,
  standard: SymbolStandard,
): SymbolImage & { cx: number; cy: number; valid: boolean } {
  if (!lettersReady.value && !isNumberSidc(sidc)) {
    loadLetterSets();
    return { ...MISSING_SYMBOL, cx: MISSING_SYMBOL.ax, cy: MISSING_SYMBOL.ay, valid: false };
  }
  try {
    const drawn = renderSymbol(sidc, { size, standard });
    // milsymbol draws in a space where the middle of the frame is at (100, 100).
    const box = / viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/.exec(drawn.svg);
    const [x, y, w, h] = box ? box.slice(1).map(Number) : [0, 0, 0, 0];
    return {
      svg: drawn.svg,
      width: drawn.width,
      height: drawn.height,
      ax: drawn.anchor.x,
      ay: drawn.anchor.y,
      cx: w ? ((100 - x!) * drawn.width) / w : drawn.anchor.x,
      cy: h ? ((100 - y!) * drawn.height) / h : drawn.anchor.y,
      valid: drawn.valid,
    };
  } catch {
    return { ...MISSING_SYMBOL, cx: MISSING_SYMBOL.ax, cy: MISSING_SYMBOL.ay, valid: false };
  }
}
