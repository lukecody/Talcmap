// Draws symbols with milsymbol (MIT), which covers the whole of APP-6 and MIL-STD-2525.
// This wrapper is the only place milsymbol is imported, and it only makes SVG text, so it works
// the same in Node and in the browser.

import ms from 'milsymbol';

/**
 * Text amplifiers a unit's `mods` record may hold, by milsymbol option name. Other keys in `mods`
 * are ignored when drawing (and kept in the board).
 */
export const TEXT_AMPLIFIERS = [
  'additionalInformation',
  'altitudeDepth',
  'combatEffectiveness',
  'commonIdentifier',
  'country',
  'direction',
  'dtg',
  'engagementBar',
  'engagementType',
  'equipmentTeardownTime',
  'evaluationRating',
  'guardedUnit',
  'headquartersElement',
  'hostile',
  'iffSif',
  'installationComposition',
  'location',
  'platformType',
  'quantity',
  'reinforcedReduced',
  'signatureEquipment',
  'specialDesignator',
  'specialHeadquarters',
  'speed',
  'staffComments',
  'type',
] as const;

/** Options for {@link renderSymbol}. */
export interface RenderSymbolOptions {
  /**
   * Symbol size in pixels: the width of a friendly land frame is 1.5 times this. The drawing is
   * larger once the size mark, staff and text are added. Defaults to 30.
   */
  size?: number;
  /** Its own name, drawn beside the frame (unique designation). */
  designation?: string;
  /** The formation it belongs to (higher formation). */
  higher?: string;
  /** Other text amplifiers, keyed as in {@link TEXT_AMPLIFIERS}. */
  mods?: Record<string, unknown>;
  /** Which standard's variants to draw where the two differ. Defaults to `APP6`. */
  standard?: 'APP6' | '2525';
  /** Set false to leave out all text around the symbol. */
  text?: boolean;
  /** Any other milsymbol option (colours, outline, stroke width). Applied last. */
  style?: Record<string, unknown>;
}

/** A drawn symbol. */
export interface RenderedSymbol {
  /** A complete `<svg>` element as text. */
  svg: string;
  /** Width of the drawing in pixels. */
  width: number;
  /** Height of the drawing in pixels. */
  height: number;
  /**
   * The point of the drawing that belongs on the unit's map position, in pixels from its top-left
   * corner: the centre of the frame, or the foot of the staff for a headquarters.
   */
  anchor: { x: number; y: number };
  /** False when milsymbol does not recognise the code and has drawn a placeholder. */
  valid: boolean;
}

/** What {@link renderUnitSymbol} needs from a unit: a board `UnitItem` fits. */
export interface RenderableUnit {
  /** Symbol identification code. */
  sidc: string;
  /** Its own name. */
  designation?: string;
  /** The formation it belongs to. */
  higher?: string;
  /** Other text amplifiers. */
  mods?: Record<string, unknown>;
}

/**
 * Draws a symbol identification code as SVG. Works with number-based (APP-6D / 2525D) and
 * letter-based (APP-6B / 2525C) codes. An unknown code still returns a drawing, with `valid`
 * false.
 */
export function renderSymbol(sidc: string, options: RenderSymbolOptions = {}): RenderedSymbol {
  const opts: Record<string, unknown> = {
    size: options.size ?? 30,
    standard: options.standard ?? 'APP6',
  };
  if (options.mods) {
    for (const key of TEXT_AMPLIFIERS) {
      const value = options.mods[key];
      if (typeof value === 'string' || typeof value === 'number') opts[key] = value;
    }
  }
  if (options.designation) opts['uniqueDesignation'] = options.designation;
  if (options.higher) opts['higherFormation'] = options.higher;
  if (options.text === false) opts['infoFields'] = false;
  Object.assign(opts, options.style);
  const symbol = new ms.Symbol(String(sidc), opts);
  const size = symbol.getSize();
  const anchor = symbol.getAnchor();
  return {
    svg: symbol.asSVG(),
    width: size.width,
    height: size.height,
    anchor: { x: anchor.x, y: anchor.y },
    valid: symbol.isValid() === true,
  };
}

/** Draws a unit from a board, with its designation, higher formation and other amplifiers. */
export function renderUnitSymbol(
  unit: RenderableUnit,
  options: RenderSymbolOptions = {},
): RenderedSymbol {
  const merged: RenderSymbolOptions = { ...options };
  if (options.designation === undefined && unit.designation) merged.designation = unit.designation;
  if (options.higher === undefined && unit.higher) merged.higher = unit.higher;
  if (options.mods === undefined && unit.mods) merged.mods = unit.mods;
  return renderSymbol(unit.sidc, merged);
}

/** True when milsymbol recognises the code and has an icon for it. */
export function isValidSidc(sidc: string): boolean {
  return new ms.Symbol(String(sidc)).isValid() === true;
}
