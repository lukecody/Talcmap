// Explains any symbol code, part by part, in plain English: the digits each part occupies, its
// name, what it means and how it shows in the drawn symbol. Number-based codes are read
// directly; letter-based codes are converted first (which needs the symbol table).

import type { Arm, Echelon } from './descriptor.js';
import { AFFILIATIONS, ARMS, ECHELONS, echName, sidcToDescriptor } from './descriptor.js';
import { letterToNumberSidc, normaliseLetterSidc, numberToLetterSidc } from './letters.js';
import type { PositionValue, SidcFields, SidcPartId, SymbolSetValue } from './positions.js';
import {
  SIDC_LAYOUT,
  amplifierValue,
  contextValue,
  frameShape,
  hqValue,
  identityValue,
  isEditionE,
  isLetterSidc,
  isNumberSidc,
  splitSidc,
  statusValue,
  symbolSetValue,
  versionValue,
} from './positions.js';
import type { SymbolEntity, SymbolStandard, SymbolTable } from './table.js';
import { ROW_FLAGS, isDrawn, rowName, symbolTable } from './table.js';

/** Options shared by the functions that put codes into words. */
export interface ExplainOptions {
  /** The symbol table. Defaults to the loaded one, if any. Pass null to do without. */
  table?: SymbolTable | null;
  /** Whose names to prefer where the standards differ. Defaults to `APP6`. */
  standard?: SymbolStandard;
}

/** One part of a code, explained. */
export interface SidcPartExplanation {
  /** Which part. `extra` is digits 21-30 of a MIL-STD-2525E code. */
  id: SidcPartId | 'extra';
  /** The standard's name for the part: `Standard identity`. */
  label: string;
  /** The same in plain words: `Whose side`. */
  plain: string;
  /** Offset of its first digit in the number code, from 0. */
  start: number;
  /** How many digits. */
  length: number;
  /** The digits. */
  code: string;
  /** What the digits stand for: `Friend`, `Fires - Mortar`. */
  name: string;
  /** What that means, in a plain sentence or two. */
  meaning: string;
  /** How it shows in the drawn symbol. */
  shows: string;
  /** False when Talcmap does not recognise the digits. */
  known: boolean;
}

/** Something wrong, or probably wrong, with a code. */
export interface SidcIssue {
  /** The part it concerns, when it is about one part. */
  part?: SidcPartId | 'extra';
  /** `error` when the code cannot be right, `warning` when it is merely unusual. */
  level: 'error' | 'warning';
  /** What is wrong, in plain words. */
  message: string;
}

/** A whole code, explained. */
export interface SidcExplanation {
  /** The text that was explained, tidied. */
  input: string;
  /** How it was written. `unknown` when it is not a symbol code at all. */
  format: 'number' | 'letter' | 'unknown';
  /** The number-based code the explanation is about (converted, for a letter code). */
  sidc: string;
  /** The letter-based equivalent, when the older editions have one and the table is loaded. */
  letter: string | null;
  /** The whole symbol in a few words: `Enemy mortar section`. */
  title: string;
  /** What the thing is and does, when the glossary knows. Otherwise an empty string. */
  does: string;
  /** Every part, in the order the digits come. Empty when the code could not be read. */
  parts: SidcPartExplanation[];
  /** Problems found. */
  issues: SidcIssue[];
  /** The digits by part, or null when the code could not be read. */
  fields: SidcFields | null;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Lower-cases ordinary words and leaves acronyms alone: `Sea Air Land (SEAL)`. */
function titleCase(name: string): string {
  return name.replace(/[A-Za-z][A-Za-z'’]*/g, (word) =>
    /^[A-Z][a-z'’]+$/.test(word) ? word.toLowerCase() : word,
  );
}

/** Which of the nine simple arms a land-unit entity names its sizes like. */
function armFamily(entity: string): Arm | 'aviation' | 'mounted' | null {
  if (entity === '121102' || entity === '121105') return 'mech';
  const type = entity.slice(0, 4);
  switch (type) {
    case '1211':
    case '1308':
    case '1201':
    case '1203':
    case '1215':
      return 'inf';
    case '1205':
    case '1213':
      return entity.slice(0, 4) === '1205' ? 'armour' : 'recce';
    case '1206':
    case '1207':
    case '1208':
      return 'aviation';
    // Corps that count in troops and squadrons: signals, special forces, bomb disposal, transport.
    case '1110':
    case '1217':
    case '1408':
    case '1636':
      return 'mounted';
    case '1510':
    case '1611':
    case '1412':
      return 'inf';
    case '1301':
    case '1303':
    case '1307':
      return 'arty';
    case '1407':
      return 'eng';
    case '1204':
      return 'at';
    case '1613':
    case '1614':
      return 'med';
    case '1634':
      return 'log';
    default:
      return null;
  }
}

const ARM_NOUNS = new Set(Object.values(ARMS).map((arm) => arm.adj));

const SIMPLE_ECHELONS: Record<string, Echelon> = Object.fromEntries(
  (Object.keys(ECHELONS) as Echelon[]).map((key) => [ECHELONS[key].amplifier, key]),
);

const GENERIC_SIZES: Record<string, string> = {
  '11': 'team',
  '12': 'squad',
  '13': 'section',
  '14': 'platoon',
  '15': 'company',
  '16': 'regiment',
  '17': 'group',
  '18': 'brigade',
  '21': 'division',
  '22': 'corps',
  '23': 'army',
  '24': 'army group',
  '25': 'theatre',
  '26': 'command',
};

const US_SIZES: Record<string, string> = {
  ...GENERIC_SIZES,
  '16': 'battalion',
  '17': 'regiment',
  '25': 'theater',
};

/**
 * The name of a size of unit, lower case. With APP-6 conventions the name is the British one for
 * the arm: an armoured platoon is a troop, an artillery company a battery, a non-infantry
 * battalion a regiment. Returns an empty string for a code that is not an echelon.
 */
export function sizeName(
  entity: string,
  amplifier: string,
  standard: SymbolStandard = 'APP6',
): string {
  const value = amplifierValue(amplifier);
  if (!value || value.kind !== 'echelon' || amplifier === '00') return '';
  const family = armFamily(entity);
  if (standard === '2525') {
    if (family === 'arty' && amplifier === '15') return 'battery';
    if ((family === 'armour' || family === 'recce') && amplifier === '15') return 'troop';
    if ((family === 'armour' || family === 'recce') && amplifier === '16') return 'squadron';
    return US_SIZES[amplifier] ?? '';
  }
  const simple = SIMPLE_ECHELONS[amplifier];
  if (family === 'aviation') {
    if (amplifier === '14') return 'flight';
    if (amplifier === '15') return 'squadron';
    if (amplifier === '16') return 'regiment';
  } else if (family === 'mounted') {
    if (simple) return echName('recce', simple);
  } else if (family && simple) return echName(family, simple);
  if (family === 'inf' && amplifier === '16') return 'battalion';
  return GENERIC_SIZES[amplifier] ?? '';
}

function entityNoun(
  fields: SidcFields,
  set: SymbolSetValue | undefined,
  table: SymbolTable | null,
  standard: SymbolStandard,
): { noun: string; does: string; icon: string; entity: SymbolEntity | undefined } {
  const fallback = set?.noun ?? 'symbol';
  if (!table) return { noun: fallback, does: '', icon: '', entity: undefined };
  const entity = table.entity(fields.symbolSet, fields.entity);
  const recipe = table.recipe(fields.symbolSet, fields.entity, fields.modifier1, fields.modifier2);
  if (recipe) return { noun: recipe.title, does: recipe.does, icon: recipe.icon ?? '', entity };
  const e = isEditionE(fields.version);
  const mods = ([1, 2] as const)
    .map((sector) => {
      const code = sector === 1 ? fields.modifier1 : fields.modifier2;
      const row = code === '00' ? undefined : table.modifier(fields.symbolSet, sector, code);
      return row ? titleCase(rowName(row, standard, e)) : '';
    })
    .filter(Boolean);
  const suffix = mods.length ? ` (${mods.join(', ')})` : '';
  const gloss = table.glossary(fields.symbolSet, fields.entity);
  if (gloss) {
    return { noun: gloss.title + suffix, does: gloss.does, icon: gloss.icon ?? '', entity };
  }
  if (!entity || fields.entity === '000000') {
    return { noun: fallback + suffix, does: '', icon: '', entity };
  }
  // No glossary entry: build a noun from the table's names. A subtype reads best after its type
  // ("machine gun, light"); and a parent with a glossary entry lends its sentence.
  const names = entity.path.map((_, i) => {
    const code =
      i === entity.path.length - 1
        ? entity.code
        : entity.code.slice(0, entity.level === 2 && i === 1 ? 4 : 2).padEnd(6, '0');
    const row = table.entity(entity.set, code);
    return titleCase(row ? rowName(row, standard, e) : entity.path[i]!);
  });
  const own = names[names.length - 1]!;
  const noun = entity.level === 2 ? `${names[names.length - 2]}, ${own}` : own;
  const parent =
    entity.level === 2 ? table.glossary(entity.set, entity.code.slice(0, 4) + '00') : undefined;
  return { noun: noun + suffix, does: parent?.does ?? '', icon: parent?.icon ?? '', entity };
}

function composeTitle(
  fields: SidcFields,
  noun: string,
  standard: SymbolStandard,
  set: SymbolSetValue | undefined,
): string {
  const identity = identityValue(fields.identity);
  let who = identity?.title ?? 'Unknown';
  if (fields.context === '1' && fields.identity === '5') who = 'Joker';
  if (fields.context === '1' && fields.identity === '6') who = 'Faker';
  const flags = Number(fields.hq) || 0;
  const planned = fields.status === '1' ? 'planned ' : '';
  const dummy = flags & 1 ? 'dummy ' : '';
  const size =
    set?.amplifier === 'echelon' ? sizeName(fields.entity, fields.amplifier, standard) : '';
  const leader =
    fields.amplifier === '71' ? ' (leader)' : fields.amplifier === '72' ? ' (deputy)' : '';
  // "tank" + "troop"; with no size the nine simple arms read better as "tank unit"; and a size
  // with no entity needs no noun at all ("Enemy division headquarters").
  const bare = fields.entity === '000000' && fields.modifier1 === '00' && fields.modifier2 === '00';
  const what = size
    ? bare
      ? size
      : `${noun} ${size}`
    : ARM_NOUNS.has(noun)
      ? `${noun} unit`
      : noun;
  const tail =
    (flags & 4 ? ' task force' : '') +
    (flags & 2 ? ' headquarters' : '') +
    leader +
    (fields.status === '3'
      ? ' (damaged)'
      : fields.status === '4'
        ? ' (destroyed)'
        : fields.status === '5'
          ? ' (full)'
          : '');
  return `${who} ${planned}${dummy}${what}${tail}`;
}

function part(
  id: SidcPartId,
  fields: SidcFields,
  value: Pick<PositionValue, 'name' | 'meaning' | 'shows'> | undefined,
  unknown: string,
): SidcPartExplanation {
  const layout = SIDC_LAYOUT.find((entry) => entry.id === id)!;
  const code = fields[id];
  return {
    id,
    label: layout.label,
    plain: layout.plain,
    start: layout.start,
    length: layout.length,
    code,
    name: value?.name ?? 'Not recognised',
    meaning: value?.meaning ?? unknown,
    shows: value?.shows ?? 'Talcmap cannot say how this is drawn.',
    known: value !== undefined,
  };
}

function named(
  value: PositionValue | undefined,
  standard: SymbolStandard,
): PositionValue | undefined {
  return value && standard === '2525' && value.us ? { ...value, name: value.us } : value;
}

function identityPart(
  fields: SidcFields,
  set: SymbolSetValue | undefined,
  standard: SymbolStandard,
): SidcPartExplanation {
  const value = identityValue(fields.identity);
  if (!value) return part('identity', fields, undefined, 'This digit is not a standard identity.');
  const A = AFFILIATIONS[value.affiliation];
  const exercise = fields.context === '1';
  if (exercise && (fields.identity === '5' || fields.identity === '6')) {
    const joker = fields.identity === '5';
    return part(
      'identity',
      fields,
      {
        name: joker ? 'Joker' : 'Faker',
        meaning: joker
          ? 'A friendly force playing a suspect for the exercise.'
          : 'A friendly force playing the enemy for the exercise.',
        shows: `The friendly frame shape, but in red${joker ? ' with a dashed outline' : ''}, and ${joker ? 'J' : 'K'} beside it.`,
      },
      '',
    );
  }
  const shape = frameShape(set?.domain ?? 'land-unit', value.affiliation);
  const frame =
    set?.domain === 'none'
      ? 'Control measures have no frame. The side may show in the colour.'
      : `${shape}, ${A.colour}${value.dashed ? ', with a dashed outline' : ''}. The shape alone tells you, even in black and white.`;
  return part(
    'identity',
    fields,
    {
      name: standard === '2525' && value.us ? value.us : value.name,
      meaning: value.meaning,
      shows: frame,
    },
    '',
  );
}

function entityPart(
  fields: SidcFields,
  set: SymbolSetValue | undefined,
  table: SymbolTable | null,
  standard: SymbolStandard,
): SidcPartExplanation {
  const setName = (set?.name ?? `symbol set ${fields.symbolSet}`).toLowerCase();
  if (fields.entity === '000000') {
    return part(
      'entity',
      fields,
      {
        name: 'Not given',
        meaning: `No particular kind of ${set?.noun ?? 'thing'} is given.`,
        shows: 'An empty frame, with no icon.',
      },
      '',
    );
  }
  if (!table) {
    return part(
      'entity',
      fields,
      {
        name: `Entity ${fields.entity}`,
        meaning: `An entity in the ${setName} symbol set. Load the symbol table to name it.`,
        shows: 'The icon in the middle of the frame.',
      },
      '',
    );
  }
  const entity = table.entity(fields.symbolSet, fields.entity);
  if (!entity) {
    return part(
      'entity',
      fields,
      undefined,
      `Talcmap has no entity ${fields.entity} in the ${setName} symbol set.`,
    );
  }
  const e = isEditionE(fields.version);
  const { does, icon } = entityNoun(
    { ...fields, modifier1: '00', modifier2: '00' },
    set,
    table,
    standard,
  );
  const name = entity.path
    .map((own, i) => (i === entity.path.length - 1 ? rowName(entity, standard, e) : own))
    .join(' - ');
  const other = standard === '2525' ? entity.name : entity.us;
  const otherStandard = standard === '2525' ? 'APP-6' : 'MIL-STD-2525';
  const alias =
    other && other !== rowName(entity, standard, e) ? ` ${otherStandard} calls it “${other}”.` : '';
  const levels = ['The broad group.', '', 'A particular kind of the type above it.'][entity.level]!;
  const meaning = (does || levels || `“${rowName(entity, standard, e)}”.`) + alias;
  const drawn = isDrawn(entity, standard) || (e && (entity.flags & ROW_FLAGS.drawnE) !== 0);
  const shows = !drawn
    ? set?.code === '25'
      ? 'Drawn as a line or an area through several points, not as a single symbol.'
      : 'Talcmap’s symbol library has no drawing for it.'
    : icon
      ? `${icon}, in the middle of the frame.`
      : set?.domain === 'none'
        ? 'The mark itself: there is no frame around it.'
        : 'The icon in the middle of the frame.';
  return part('entity', fields, { name, meaning, shows }, '');
}

function modifierPart(
  sector: 1 | 2,
  fields: SidcFields,
  table: SymbolTable | null,
  standard: SymbolStandard,
): SidcPartExplanation {
  const id = sector === 1 ? 'modifier1' : 'modifier2';
  const code = fields[id];
  const where = sector === 1 ? 'above' : 'below';
  if (code === '00') {
    return part(
      id,
      fields,
      {
        name: 'None',
        meaning: sector === 1 ? 'No first modifier.' : 'No second modifier.',
        shows: 'Nothing is drawn for it.',
      },
      '',
    );
  }
  const shows = `Drawn inside the frame, ${where} the main icon.`;
  // MIL-STD-2525E's 30-digit form can point a modifier at the table common to every symbol set.
  const common = fields.extra[sector - 1] === '1';
  if (table && common) {
    const row = table.commonModifier(sector, `1${code}`);
    if (row) {
      return part(
        id,
        fields,
        {
          name: row.name,
          meaning: `A ${row.category.toLowerCase()} detail from MIL-STD-2525E’s table of modifiers common to every symbol set.`,
          shows,
        },
        '',
      );
    }
  }
  if (!table) {
    return part(
      id,
      fields,
      {
        name: `Modifier ${code}`,
        meaning: 'Adds detail to the entity. Load the symbol table to name it.',
        shows,
      },
      '',
    );
  }
  const row = table.modifier(fields.symbolSet, sector, code);
  if (!row) {
    return part(
      id,
      fields,
      undefined,
      `Talcmap has no ${sector === 1 ? 'first' : 'second'} modifier ${code} in this symbol set.`,
    );
  }
  const e = isEditionE(fields.version);
  const name = rowName(row, standard, e);
  const gloss = table.modifierGlossary(fields.symbolSet, sector, code);
  // The glossary describes the APP-6 meaning; where 2525 gives the code another meaning, skip it.
  const usesGloss = gloss && !(standard === '2525' && row.us) && !(e && row.nameE);
  const other = standard === '2525' ? row.name : row.us;
  const otherStandard = standard === '2525' ? 'APP-6' : 'MIL-STD-2525';
  const alias = other && other !== name ? ` ${otherStandard} uses this code for “${other}”.` : '';
  const meaning = (usesGloss ? gloss.does : `Adds “${name}” to what the icon says.`) + alias;
  return part(id, fields, { name, meaning, shows }, '');
}

function amplifierPart(
  fields: SidcFields,
  set: SymbolSetValue | undefined,
  standard: SymbolStandard,
): SidcPartExplanation {
  const value = amplifierValue(fields.amplifier);
  if (!value)
    return part('amplifier', fields, undefined, 'These digits are not a size or mobility mark.');
  if (value.kind === 'echelon' && fields.amplifier !== '00') {
    const size = sizeName(fields.entity, fields.amplifier, standard);
    const generic = standard === '2525' && value.us ? value.us : value.name;
    const british = size && generic.toLowerCase() !== size ? ` Here that is a ${size}.` : '';
    return part(
      'amplifier',
      fields,
      { name: generic, meaning: value.meaning + british, shows: value.shows },
      '',
    );
  }
  if (fields.amplifier === '00' && set && set.amplifier !== 'echelon') {
    return part(
      'amplifier',
      fields,
      {
        name: 'Not given',
        meaning:
          set.amplifier === 'none'
            ? 'Not used for this kind of symbol.'
            : 'No mobility or other mark is given.',
        shows: 'Nothing is drawn for it.',
      },
      '',
    );
  }
  return part('amplifier', fields, named(value, standard), '');
}

/** Checks a number code part by part. Used by {@link explainSidc} and `validateSidc`. */
export function sidcIssues(
  fields: SidcFields,
  table: SymbolTable | null,
  standard: SymbolStandard = 'APP6',
): SidcIssue[] {
  const issues: SidcIssue[] = [];
  const add = (part: SidcPartId | 'extra', level: SidcIssue['level'], message: string): void => {
    issues.push({ part, level, message });
  };
  if (!versionValue(fields.version))
    add('version', 'warning', `Version ${fields.version} is not one Talcmap knows.`);
  if (!contextValue(fields.context))
    add('context', 'error', `Context ${fields.context} is not defined.`);
  if (!identityValue(fields.identity))
    add('identity', 'error', `Standard identity ${fields.identity} is not defined.`);
  const set = symbolSetValue(fields.symbolSet);
  if (!set) add('symbolSet', 'error', `Symbol set ${fields.symbolSet} is not defined.`);
  if (!statusValue(fields.status))
    add('status', 'error', `Status ${fields.status} is not defined.`);
  if (!hqValue(fields.hq)) add('hq', 'error', `Digit 8 must be 0 to 7, not ${fields.hq}.`);
  else if (set && !set.hq && fields.hq !== '0' && !(fields.hq === '1' && set.domain !== 'none')) {
    add('hq', 'warning', `Headquarters and task force marks are for units, not for ${set.noun}s.`);
  }
  const amplifier = amplifierValue(fields.amplifier);
  if (!amplifier)
    add('amplifier', 'error', `Echelon or mobility ${fields.amplifier} is not defined.`);
  else if (set && fields.amplifier !== '00' && set.amplifier !== amplifier.kind) {
    add(
      'amplifier',
      'warning',
      set.amplifier === 'none'
        ? `A ${set.noun} takes no size or mobility mark.`
        : `“${amplifier.name}” is a ${amplifier.kind} mark, but a ${set.noun} takes ${set.amplifier === 'echelon' ? 'a size' : set.amplifier === 'mobility' ? 'a mobility mark' : 'a different mark'}.`,
    );
  }
  if (table && set) {
    const e = isEditionE(fields.version);
    const entity = table.entity(fields.symbolSet, fields.entity);
    if (!entity && fields.entity !== '000000')
      add(
        'entity',
        'error',
        `There is no entity ${fields.entity} in the ${set.name.toLowerCase()} symbol set.`,
      );
    else if (entity && !isDrawn(entity, standard) && !(e && entity.flags & ROW_FLAGS.drawnE)) {
      add(
        'entity',
        'warning',
        set.code === '25'
          ? 'This control measure is a line or an area, which is not drawn as a point symbol.'
          : `This entity is not drawn with ${standard === '2525' ? 'MIL-STD-2525' : 'APP-6'} conventions.`,
      );
    }
    ([1, 2] as const).forEach((sector) => {
      const id = sector === 1 ? 'modifier1' : 'modifier2';
      const code = fields[id];
      if (code === '00') return;
      const common = fields.extra[sector - 1] === '1';
      const row = common
        ? table.commonModifier(sector, `1${code}`)
        : table.modifier(fields.symbolSet, sector, code);
      if (!row)
        add(
          id,
          'error',
          `There is no ${sector === 1 ? 'first' : 'second'} modifier ${code} in the ${set.name.toLowerCase()} symbol set.`,
        );
    });
  }
  return issues;
}

/**
 * Explains a symbol code part by part. Number-based codes (20 digits, or 30 for MIL-STD-2525E)
 * are explained as they stand. A 15-character letter-based code is converted to its number-based
 * equivalent first, which needs the symbol table; the explanation is then of that code. Text that
 * is neither comes back with `format: 'unknown'` and no parts.
 *
 * Without the symbol table every positional part is still explained, but the entity and the
 * modifiers are named only by their digits.
 */
export function explainSidc(input: string, options: ExplainOptions = {}): SidcExplanation {
  const table = options.table === undefined ? symbolTable() : options.table;
  const standard = options.standard ?? 'APP6';
  const text = String(input).trim().replace(/\s+/g, '');
  const failed = (
    message: string,
    format: SidcExplanation['format'] = 'unknown',
  ): SidcExplanation => ({
    input: text,
    format,
    sidc: text,
    letter: null,
    title: 'Unknown symbol',
    does: '',
    parts: [],
    issues: [{ level: 'error', message }],
    fields: null,
  });
  let sidc = text;
  let format: SidcExplanation['format'] = 'number';
  let letter: string | null = null;
  const issues: SidcIssue[] = [];
  if (!isNumberSidc(text)) {
    if (/^\d+$/.test(text)) {
      return failed(
        `A number code has 20 digits (or 30 for MIL-STD-2525E). This has ${text.length}.`,
      );
    }
    const notCode = 'This is not a symbol code. Use 20 digits, or 15 letters for the older form.';
    if (!isLetterSidc(text.padEnd(15, '-')) || text.length < 4 || text.length > 15) {
      return failed(notCode);
    }
    format = 'letter';
    letter = normaliseLetterSidc(text);
    if (!table)
      return failed(
        'Letter codes are converted with the symbol table, which is not loaded yet.',
        'letter',
      );
    const converted = letterToNumberSidc(letter, table);
    if (!converted) return failed(notCode);
    sidc = converted.sidc;
    if (!converted.exact) {
      issues.push({
        part: 'entity',
        level: 'warning',
        message:
          'This exact letter code has no number-based twin, so the nearest broader symbol is shown.',
      });
    }
  }
  const fields = splitSidc(sidc)!;
  const set = symbolSetValue(fields.symbolSet);
  const parts: SidcPartExplanation[] = [
    part(
      'version',
      fields,
      versionValue(fields.version),
      'Talcmap does not know this edition and reads the code like version 10.',
    ),
    part(
      'context',
      fields,
      contextValue(fields.context),
      'This digit is not a context Talcmap knows.',
    ),
    identityPart(fields, set, standard),
    part('symbolSet', fields, named(set, standard), 'Talcmap does not know this symbol set.'),
    part(
      'status',
      fields,
      named(statusValue(fields.status), standard),
      'This digit is not a status.',
    ),
    part('hq', fields, named(hqValue(fields.hq), standard), 'This digit must be 0 to 7.'),
    amplifierPart(fields, set, standard),
    entityPart(fields, set, table, standard),
    modifierPart(1, fields, table, standard),
    modifierPart(2, fields, table, standard),
  ];
  if (fields.extra) {
    parts.push({
      id: 'extra',
      label: 'MIL-STD-2525E fields',
      plain: 'Extra fields in the 30-digit form',
      start: 20,
      length: 10,
      code: fields.extra,
      name: '30-digit form',
      meaning:
        'Digits 21 and 22 say whether each modifier comes from the table common to every symbol set; digit 23 can override the frame shape. Talcmap does not read the rest.',
      shows: 'Only the frame override and the common modifiers change the drawing.',
      known: true,
    });
  }
  issues.push(...sidcIssues(fields, table, standard));
  const simple = sidcToDescriptor(sidc);
  const { noun, does } = entityNoun(fields, set, table, standard);
  let title = composeTitle(fields, noun, standard, set);
  if (simple && standard === 'APP6') {
    // The simple set keeps the wording it has always had.
    const size = simple.ech ? echName(simple.fn, simple.ech) : 'unit';
    title = `${AFFILIATIONS[simple.a].name} ${simple.planned ? 'planned ' : ''}${ARMS[simple.fn].adj} ${size}${simple.hq ? ' headquarters' : ''}`;
  }
  if (letter === null && table) letter = numberToLetterSidc(sidc, table)?.sidc ?? null;
  return { input: text, format, sidc, letter, title: capital(title), does, parts, issues, fields };
}

/** Checks a code and lists what is wrong or unusual about it. An empty list means it is fine. */
export function validateSidc(sidc: string, options: ExplainOptions = {}): SidcIssue[] {
  return explainSidc(sidc, options).issues;
}

/** The whole symbol in a few words, for any code: `Enemy mortar section`. */
export function sidcTitle(sidc: string, options: ExplainOptions = {}): string {
  return explainSidc(sidc, options).title;
}
