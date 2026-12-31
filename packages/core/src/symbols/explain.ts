// Plain-English titles and breakdowns of unit symbols. For the simple set the wording is the
// prototype's. Any other code gets a structural explanation built from the fields every code has.

import type { UnitDescriptor } from './descriptor.js';
import {
  AFFILIATIONS,
  ARMS,
  ECHELONS,
  descriptorToSidc,
  echName,
  letterSidc,
  sidcToDescriptor,
} from './descriptor.js';
import type { ExplainOptions, SidcExplanation } from './explain-sidc.js';
import { explainSidc, sizeName } from './explain-sidc.js';
import { amplifierValue, frameShape, identityValue, symbolSetValue } from './positions.js';
import type { SidcInfo, StandardIdentity } from './sidc.js';
import { readSidc } from './sidc.js';
import { symbolTable } from './table.js';

/** One part of a symbol, explained. */
export interface ExplainedPart {
  /** Which part of the symbol, for example `Frame`. */
  key: string;
  /** What it shows, for example `Rectangle, blue`. */
  value: string;
  /** What that means. */
  meaning: string;
}

/** A symbol broken down for someone who has never read one. */
export interface UnitExplanation {
  /** The whole symbol in a few words, for example `Enemy tank troop`. */
  title: string;
  /** Each part and what it means, in reading order. */
  parts: ExplainedPart[];
  /** The code the explanation was made from (number-based for simple units). */
  sidc: string;
  /** The matching letter-based MIL-STD-2525C code, for simple units only. */
  letterSidc: string | null;
  /** True when the code is one of the simple set, so the explanation names the arm. */
  simple: boolean;
  /** What the thing is and does, in a sentence, when Talcmap knows. Otherwise an empty string. */
  does: string;
}

/** What {@link explainUnit} needs from a unit: a board `UnitItem` fits. */
export interface ExplainableUnit {
  /** Symbol identification code. */
  sidc: string;
  /** Its own name, when it has one. */
  designation?: string;
}

const IDENTITY_NAMES: Record<StandardIdentity, string> = {
  pending: 'Pending',
  unknown: 'Unknown',
  'assumed friend': 'Assumed friendly',
  friend: 'Friendly',
  neutral: 'Neutral',
  suspect: 'Suspect',
  hostile: 'Enemy',
};

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A short title for a unit: "Enemy tank troop", "Friendly mechanised infantry battalion
 * headquarters". Pass a descriptor from the simple set, or any symbol identification code.
 * Codes outside the simple set get a structural title such as "Friendly land unit, division".
 */
export function unitTitle(unit: UnitDescriptor | string, options: ExplainOptions = {}): string {
  if (typeof unit !== 'string') return simpleTitle(unit);
  const d = sidcToDescriptor(unit);
  if (d && options.standard !== '2525') return simpleTitle(d);
  const table = options.table === undefined ? symbolTable() : options.table;
  if (table) {
    const x = explainSidc(unit, { ...options, table });
    if (x.fields) return x.title;
  }
  if (d) return simpleTitle(d);
  const info = readSidc(unit);
  return info ? structuralTitle(info) : 'Unknown symbol';
}

function simpleTitle(d: UnitDescriptor): string {
  const size = d.ech ? echName(d.fn, d.ech) : 'unit';
  const planned = d.planned ? 'planned ' : '';
  return `${AFFILIATIONS[d.a].name} ${planned}${ARMS[d.fn].adj} ${size}${d.hq ? ' headquarters' : ''}`;
}

function structuralTitle(info: SidcInfo): string {
  const planned = info.status === 'planned' ? 'planned ' : '';
  const size = info.echelon ? `, ${info.echelon.name.toLowerCase()}` : '';
  const hq = info.hq ? ' headquarters' : '';
  return `${IDENTITY_NAMES[info.identity]} ${planned}${info.symbolSetName.toLowerCase()}${size}${hq}`;
}

/** Explains a unit from the simple set, part by part. `designation` is its own name, if any. */
export function explainDescriptor(d: UnitDescriptor, designation = ''): UnitExplanation {
  const A = AFFILIATIONS[d.a];
  const F = ARMS[d.fn];
  const parts: ExplainedPart[] = [
    {
      key: 'Frame',
      value: `${A.shape}, ${A.colour}`,
      meaning: `${A.name}. The frame shape alone tells you, even in black and white.`,
    },
    { key: 'Icon', value: F.icon, meaning: `${F.name}. ${F.does}` },
  ];
  if (d.ech) {
    const E = ECHELONS[d.ech];
    parts.push({
      key: 'Above',
      value: E.mark,
      meaning: `${capital(echName(d.fn, d.ech))}: ${E.size}.`,
    });
  }
  parts.push(outlinePart(!!d.planned));
  if (d.hq) parts.push(STAFF_PART);
  if (designation) parts.push(namePart(designation));
  return {
    title: simpleTitle(d),
    parts,
    sidc: descriptorToSidc(d),
    letterSidc: letterSidc(d),
    simple: true,
    does: F.does,
  };
}

/**
 * Explains any unit, part by part. Units from the simple set get the full plain-English
 * breakdown. Any other code falls back to what its structure says: whose it is, which symbol set,
 * what size and what status. Text that is not a code at all gets a single part saying so.
 */
export function explainUnit(unit: ExplainableUnit, options: ExplainOptions = {}): UnitExplanation {
  const d = sidcToDescriptor(unit.sidc);
  if (d && options.standard !== '2525') {
    return { ...explainDescriptor(d, unit.designation), sidc: canonical(unit.sidc, d) };
  }
  const table = options.table === undefined ? symbolTable() : options.table;
  if (table) {
    const x = explainSidc(unit.sidc, { ...options, table });
    if (x.fields) return fromSidcExplanation(x, unit.designation ?? '', d);
  }
  if (d) return { ...explainDescriptor(d, unit.designation), sidc: canonical(unit.sidc, d) };
  const info = readSidc(unit.sidc);
  if (!info) {
    return {
      title: 'Unknown symbol',
      parts: [
        {
          key: 'Code',
          value: unit.sidc,
          meaning: 'This is not a symbol code Talcmap can read.',
        },
      ],
      sidc: unit.sidc,
      letterSidc: null,
      simple: false,
      does: '',
    };
  }
  const land =
    info.format === 'number' ? ['10', '11'].includes(info.symbolSet) : info.symbolSet === 'G';
  const A = AFFILIATIONS[info.affiliation];
  const who = IDENTITY_NAMES[info.identity];
  const parts: ExplainedPart[] = [
    {
      key: 'Frame',
      value: land ? `${A.shape}, ${A.colour}` : capital(A.colour),
      meaning: land
        ? `${who}. The frame shape alone tells you, even in black and white.`
        : `${who}. The colour and the frame shape both show whose it is.`,
    },
    {
      key: 'Icon',
      value: info.symbolSetName,
      meaning: `Symbol set: ${info.symbolSetName.toLowerCase()}. Entity code ${info.entity}.`,
    },
  ];
  if (info.echelon) {
    parts.push({ key: 'Above', value: info.echelon.mark, meaning: `${info.echelon.name}.` });
  }
  parts.push(
    info.status === 'present' || info.status === 'planned'
      ? outlinePart(info.status === 'planned')
      : { key: 'Status', value: capital(info.status), meaning: `Reported as ${info.status}.` },
  );
  if (info.hq) parts.push(STAFF_PART);
  if (info.taskForce) {
    parts.push({
      key: 'Bracket',
      value: 'Bracket over the top',
      meaning: 'A task force: units grouped for one job.',
    });
  }
  if (info.dummy) {
    parts.push({
      key: 'Roof',
      value: 'Dotted roof over the top',
      meaning: 'A feint or dummy, meant to deceive.',
    });
  }
  if (info.context !== 'reality') {
    parts.push({
      key: 'Context',
      value: capital(info.context),
      meaning: `Marked as ${info.context}, not real operations.`,
    });
  }
  if (unit.designation) parts.push(namePart(unit.designation));
  return {
    title: structuralTitle(info),
    parts,
    sidc: unit.sidc,
    letterSidc: info.format === 'letter' ? unit.sidc : null,
    simple: false,
    does: '',
  };
}

/**
 * The drawn-symbol reading of a code explained by {@link explainSidc}: the same parts a reader
 * meets on the map (frame, icon, what is above and below it, outline, staff), in that order.
 */
function fromSidcExplanation(
  x: SidcExplanation,
  designation: string,
  d: UnitDescriptor | null,
): UnitExplanation {
  const fields = x.fields!;
  const by = (id: string): SidcExplanation['parts'][number] => x.parts.find((p) => p.id === id)!;
  const set = symbolSetValue(fields.symbolSet);
  const identity = identityValue(fields.identity);
  const A = AFFILIATIONS[identity?.affiliation ?? 'U'];
  const who = by('identity');
  const plainSide = ['1', '3', '4', '6'].includes(fields.identity) && who.name !== 'Faker';
  const parts: ExplainedPart[] = [];
  if (set?.domain === 'none') {
    parts.push({
      key: 'Frame',
      value: 'None',
      meaning: 'A control measure: a mark that organises the plan, not a force.',
    });
  } else {
    const shape = frameShape(set?.domain ?? 'land-unit', identity?.affiliation ?? 'U');
    const joker = who.name === 'Joker' || who.name === 'Faker';
    parts.push({
      key: 'Frame',
      value: joker
        ? `${frameShape(set?.domain ?? 'land-unit', 'F')}, red`
        : `${shape}, ${A.colour}${identity?.dashed ? ', dashed' : ''}`,
      meaning: plainSide
        ? `${identity!.title}. The frame shape alone tells you, even in black and white.`
        : `${joker ? who.name : (identity?.title ?? 'Unknown')}. ${who.meaning}`,
    });
  }
  const entity = by('entity');
  // One of the nine arms keeps its familiar wording, whatever else the code carries.
  const armKey =
    fields.symbolSet === '10' && fields.modifier1 === '00' && fields.modifier2 === '00'
      ? (Object.keys(ARMS) as (keyof typeof ARMS)[]).find((fn) => ARMS[fn].entity === fields.entity)
      : undefined;
  const arm = d ? ARMS[d.fn] : armKey ? ARMS[armKey] : null;
  const names = entity.name.split(' - ');
  const leaf = names[names.length - 1]!;
  // The standard's name without its broad group, and without the note on the other standard's
  // name, which belongs in the symbol builder.
  const entityName = names.slice(names.length > 2 ? 1 : names.length > 1 ? -1 : 0).join(', ');
  const entityMeaning = entity.meaning.replace(/ (APP-6|MIL-STD-2525) calls it “[^”]*”\.$/, '');
  const iconWords =
    / in the middle of the frame\.$/.test(entity.shows) && !entity.shows.startsWith('The icon')
      ? entity.shows.replace(/, in the middle of the frame\.$/, '')
      : leaf;
  parts.push(
    arm
      ? { key: 'Icon', value: arm.icon, meaning: `${arm.name}. ${arm.does}` }
      : {
          key: 'Icon',
          value: iconWords,
          meaning: entity.known ? `${entityName}. ${entityMeaning}` : entity.meaning,
        },
  );
  for (const id of ['modifier1', 'modifier2'] as const) {
    const m = by(id);
    if (m.code === '00') continue;
    parts.push({
      key: id === 'modifier1' ? 'Top of icon' : 'Bottom of icon',
      value: m.name,
      meaning: m.meaning,
    });
  }
  const amplifier = amplifierValue(fields.amplifier);
  if (amplifier && fields.amplifier !== '00') {
    if (amplifier.kind === 'echelon') {
      const simple = (Object.keys(ECHELONS) as (keyof typeof ECHELONS)[]).find(
        (k) => ECHELONS[k].amplifier === fields.amplifier,
      );
      const name = sizeName(fields.entity, fields.amplifier) || amplifier.name.toLowerCase();
      parts.push({
        key: 'Above',
        value: amplifier.mark,
        meaning: simple
          ? `${capital(name)}: ${ECHELONS[simple].size}.`
          : `${capital(name)}. ${amplifier.meaning}`,
      });
    } else {
      parts.push({
        key: amplifier.kind === 'leadership' ? 'Above' : 'Below',
        value: by('amplifier').name,
        meaning: amplifier.meaning,
      });
    }
  }
  const status = by('status');
  parts.push(
    fields.status === '0' || fields.status === '1'
      ? outlinePart(fields.status === '1')
      : { key: 'Status', value: status.name, meaning: `${status.meaning} ${status.shows}` },
  );
  const flags = Number(fields.hq) || 0;
  if (flags & 2) parts.push(STAFF_PART);
  if (flags & 4) {
    parts.push({
      key: 'Bracket',
      value: 'Bracket over the top',
      meaning: 'A task force: units grouped for one job.',
    });
  }
  if (flags & 1) {
    parts.push({
      key: 'Roof',
      value: 'Dotted roof over the top',
      meaning: 'A feint or dummy, meant to deceive.',
    });
  }
  if (fields.context !== '0') {
    const context = by('context');
    parts.push({
      key: 'Context',
      value: context.name,
      meaning: `${context.meaning} ${context.shows}`,
    });
  }
  if (designation) parts.push(namePart(designation));
  return {
    title: x.title,
    parts,
    sidc: x.sidc,
    letterSidc: d ? letterSidc(d) : x.letter,
    simple: d !== null,
    does: arm ? arm.does : x.does,
  };
}

/** Keeps a number-based code as given, and turns a simple letter code into its number code. */
function canonical(sidc: string, d: UnitDescriptor): string {
  return /^\d+$/.test(sidc.trim()) ? sidc.trim() : descriptorToSidc(d);
}

const STAFF_PART: ExplainedPart = {
  key: 'Staff',
  value: 'Line down from the frame',
  meaning: 'This is the headquarters of that unit.',
};

function outlinePart(planned: boolean): ExplainedPart {
  return {
    key: 'Outline',
    value: planned ? 'Dashed' : 'Solid',
    meaning: planned ? 'Planned or expected, not there yet.' : 'There now.',
  };
}

function namePart(designation: string): ExplainedPart {
  return { key: 'Right', value: designation, meaning: 'Its own name (unique designation).' };
}
