// Reads a typed description such as "enemy tank platoon" into a unit descriptor.

import type { UnitDescriptor } from './descriptor.js';
import { ARMS, descriptorToSidc, sidcToDescriptor } from './descriptor.js';
import { BLANK_SIDC, setSidcPart, setSidcSymbol } from './edit.js';
import { identityValue, joinSidc, splitSidc, symbolSetValue } from './positions.js';
import type { SymbolHit } from './search.js';
import { searchSymbols } from './search.js';
import type { SymbolStandard, SymbolTable } from './table.js';
import { symbolTable } from './table.js';

/**
 * Picks the side, arm, size, headquarters flag and planned flag out of plain words.
 * "enemy tank platoon" gives `{ a: 'H', fn: 'armour', ech: 'pl' }`. Only what the text mentions
 * is set, so merge the result over the builder's current choice.
 */
export function parseUnitDescription(text: string): Partial<UnitDescriptor> {
  const t =
    ' ' +
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9 -]/g, ' ') +
    ' ';
  const has = (re: RegExp): boolean => re.test(t);
  const out: Partial<UnitDescriptor> = {};
  if (has(/ (enemy|hostile|red|opfor|threat|adversary) /)) out.a = 'H';
  else if (has(/ (friendly|own|blue|our|friend) /)) out.a = 'F';
  else if (has(/ neutral /)) out.a = 'N';
  else if (has(/ (unknown|suspect|unidentified) /)) out.a = 'U';
  if (has(/ (mech|mechanised|mechanized|armoured infantry|armored infantry|ifv|warrior|bmp) /))
    out.fn = 'mech';
  else if (has(/ (anti-tank|anti tank|antitank|anti-armour|anti armour|atgm|javelin) /))
    out.fn = 'at';
  else if (has(/ (tank|tanks|armour|armor|armoured|armored|mbt) /)) out.fn = 'armour';
  else if (has(/ (recce|recon|reconnaissance|scout|scouts|cavalry|cav|observation) /))
    out.fn = 'recce';
  else if (has(/ (artillery|arty|gun|guns|battery|howitzer|mortar|mortars|fires) /))
    out.fn = 'arty';
  else if (has(/ (engineer|engineers|sapper|sappers|eng) /)) out.fn = 'eng';
  else if (has(/ (medic|medical|ambulance|aid|casevac) /)) out.fn = 'med';
  else if (has(/ (logistic|logistics|supply|log|fuel|ammo|ammunition|transport) /)) out.fn = 'log';
  else if (has(/ (infantry|inf|rifle|rifles|riflemen|foot|soldiers) /)) out.fn = 'inf';
  if (has(/ (section|squad|sect|sec) /)) out.ech = 'sec';
  else if (has(/ (platoon|pl|plt|troop|tp) /)) out.ech = 'pl';
  else if (has(/ (company|coy|battery|bty|squadron|sqn) /)) out.ech = 'coy';
  else if (has(/ (battalion|bn|btn|bg|battlegroup) /)) out.ech = 'bn';
  else if (has(/ (regiment|regt) /)) out.ech = 'regt';
  else if (has(/ (brigade|bde) /)) out.ech = 'bde';
  if (has(/ (hq|headquarters|command post|cp) /)) out.hq = true;
  if (has(/ (planned|anticipated|future|expected) /)) out.planned = true;
  return out;
}

// ---------- descriptions resolved through the symbol table ----------

/** What a typed description came to. */
export interface ResolvedDescription {
  /** The code for the symbol described, built on `base`. */
  sidc: string;
  /**
   * Where the symbol came from: `simple` for one of the nine arms (exactly what
   * {@link parseUnitDescription} gives), `table` for a symbol found in the full table, `none`
   * when the text named no kind of thing and only the side, size or status changed.
   */
  source: 'simple' | 'table' | 'none';
  /** What {@link parseUnitDescription} made of the text. */
  parsed: Partial<UnitDescriptor>;
  /** The table entry used, when `source` is `table`. */
  hit: SymbolHit | null;
}

/** Options for {@link resolveUnitDescription}. */
export interface ResolveOptions {
  /** The symbol table. Defaults to the loaded one. Without one, only the simple set is understood. */
  table?: SymbolTable | null;
  /** Whose names and drawings to use. */
  standard?: SymbolStandard;
  /** The code to build on: what the text does not mention is kept from it. */
  base?: string;
}

// The words parseUnitDescription takes as a side, a size, a headquarters or a status. What is
// left over is the thing being described.
const NOT_THE_THING = new Set(
  (
    'enemy hostile red opfor threat adversary friendly own blue our friend neutral unknown suspect ' +
    'unidentified section squad sect sec platoon pl plt troop tp company coy battery bty squadron ' +
    'sqn battalion bn btn bg battlegroup regiment regt brigade bde hq headquarters command post cp ' +
    'planned anticipated future expected a an the of unit units ' +
    // Sizes only the resolver knows, and plurals.
    'team crew division div corps sections platoons troops companies batteries squadrons ' +
    'battalions regiments brigades divisions teams'
  ).split(' '),
);

// Every word that makes parseUnitDescription choose one of the nine arms.
const ARM_WORDS = new Set(
  (
    'mech mechanised mechanized armoured armored infantry ifv warrior bmp anti-tank anti tank ' +
    'antitank anti-armour armour atgm javelin tanks armor mbt recce recon reconnaissance scout ' +
    'scouts cavalry cav observation artillery arty gun guns battery howitzer mortar mortars fires ' +
    'engineer engineers sapper sappers eng medic medical ambulance aid casevac logistic logistics ' +
    'supply log fuel ammo ammunition transport inf rifle rifles riflemen foot soldiers'
  ).split(' '),
);

// Words the old parser folds into one of the nine arms, but which have a symbol of their own.
const BETTER_IN_TABLE = new Set(['mortar', 'mortars']);

// Sizes beyond the six of the simple set, for symbols from the table.
const MORE_SIZES: [RegExp, string][] = [
  [/ (team|crew|fire team) /, '11'],
  [/ (division|div) /, '21'],
  [/ corps /, '22'],
];

const SIZE_CODES: Record<string, string> = { sec: '13', pl: '14', coy: '15', bn: '16', regt: '17', bde: '18' }; // prettier-ignore
const SIDE_DIGITS: Record<string, string> = { F: '3', H: '6', N: '4', U: '1' };

/**
 * Turns a typed description into a symbol code, using the whole symbol table where it helps.
 *
 * Anything {@link parseUnitDescription} understands gives exactly the code it always has. On top
 * of that, a description that names something outside the nine simple arms ("neutral field
 * hospital", "hostile attack helicopter", "friendly mortar section") is looked up in the table.
 * The side, size, headquarters and planned words work the same in both cases, and whatever the
 * text does not mention is kept from `base`, except that a symbol found in the table has a size
 * mark only when the text names a size.
 */
export function resolveUnitDescription(
  text: string,
  options: ResolveOptions = {},
): ResolvedDescription {
  const table = options.table === undefined ? symbolTable() : options.table;
  const parsed = parseUnitDescription(text);
  const clean = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, ' ');
  const spaced = ` ${clean} `;
  const residual = clean.split(/\s+/).filter((word) => word && !NOT_THE_THING.has(word));
  const base = splitSidc(options.base ?? '') ?? splitSidc(BLANK_SIDC)!;

  let hit: SymbolHit | null = null;
  const phrase = residual.join(' ');
  const onlyArmWords = residual.every((word) => ARM_WORDS.has(word));
  if (table && phrase) {
    const search = { limit: 1, ...(options.standard ? { standard: options.standard } : {}) };
    // A size word means a unit is meant: look among units first ("attack helicopter squadron").
    const wantsUnit =
      parsed.ech !== undefined || MORE_SIZES.some(([pattern]) => pattern.test(spaced));
    const best =
      (wantsUnit
        ? searchSymbols(table, phrase, { ...search, sets: ['10', '11'] })[0]
        : undefined) ?? searchSymbols(table, phrase, search)[0];
    const sameAsSimple =
      best !== undefined &&
      parsed.fn !== undefined &&
      best.set === '10' &&
      best.entity === ARMS[parsed.fn].entity &&
      best.m1 === '00' &&
      best.m2 === '00';
    if (best && !sameAsSimple) {
      const exact = best.score >= 900;
      const preferred = residual.some((word) => BETTER_IN_TABLE.has(word));
      // Words the simple parser knows stay with the simple set, unless the phrase as a whole is
      // the name of something else ("armoured recce") or is better served by the table.
      if (!parsed.fn || !onlyArmWords || (exact && (residual.length > 1 || preferred))) hit = best;
    }
  }

  // Start from the base, without the marks a description sets afresh each time.
  const fields = { ...base, status: base.status === '1' ? '0' : base.status };
  fields.hq = String(Number(fields.hq) & ~2);
  if (parsed.a) fields.identity = SIDE_DIGITS[parsed.a]!;
  let source: ResolvedDescription['source'] = 'none';
  if (hit) {
    source = 'table';
    Object.assign(fields, splitSidc(setSidcSymbol(joinSidc(fields), hit)));
  } else if (parsed.fn) {
    source = 'simple';
    const side = parsed.a ?? identityValue(fields.identity)?.affiliation ?? 'F';
    const descriptor: UnitDescriptor = { a: side, fn: parsed.fn };
    const keep = sidcToDescriptor(joinSidc(base));
    const ech = parsed.ech ?? keep?.ech;
    if (ech) descriptor.ech = ech;
    if (parsed.hq) descriptor.hq = true;
    if (parsed.planned) descriptor.planned = true;
    const simple = descriptorToSidc(descriptor);
    // Keep an identity the simple set cannot express (assumed friend, say) when no side is named.
    return {
      sidc: parsed.a ? simple : setSidcPart(simple, 'identity', fields.identity),
      source,
      parsed,
      hit: null,
    };
  }
  const set = symbolSetValue(fields.symbolSet);
  if (set?.amplifier === 'echelon') {
    const more = MORE_SIZES.find(([pattern]) => pattern.test(spaced));
    if (parsed.ech) fields.amplifier = SIZE_CODES[parsed.ech]!;
    else if (more) fields.amplifier = more[1];
    // A symbol named from the table carries a size only when the text gives one: a field
    // hospital described after a tank platoon is not a platoon.
    else if (hit) fields.amplifier = '00';
  }
  if (parsed.hq && set?.hq) fields.hq = String(Number(fields.hq) | 2);
  if (parsed.planned) fields.status = '1';
  return { sidc: joinSidc(fields), source, parsed, hit };
}
