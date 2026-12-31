// Reads the structure of a symbol identification code without knowing what every entity means:
// whose it is, which symbol set, what size, what status. Enough to describe any code in plain
// words. Full entity name tables come in a later stage.

import type { Affiliation } from './descriptor.js';

/** Standard identity: finer than the four frame shapes. */
export type StandardIdentity =
  'pending' | 'unknown' | 'assumed friend' | 'friend' | 'neutral' | 'suspect' | 'hostile';

/** What a code says about a symbol's condition. */
export type SymbolStatus =
  'present' | 'planned' | 'fully capable' | 'damaged' | 'destroyed' | 'full to capacity';

/** The structural fields of a symbol identification code. */
export interface SidcInfo {
  /** `number` for 20-digit APP-6D / 2525D codes, `letter` for 15-character APP-6B / 2525C codes. */
  format: 'number' | 'letter';
  /** Standard identity. */
  identity: StandardIdentity;
  /** Which of the four frame shapes it is drawn with. */
  affiliation: Affiliation;
  /** Reality, exercise or simulation. */
  context: 'reality' | 'exercise' | 'simulation';
  /** Symbol set digits (number codes) or battle dimension letter (letter codes). */
  symbolSet: string;
  /** Symbol set or battle dimension in words, for example `Land unit`. */
  symbolSetName: string;
  /** Condition. */
  status: SymbolStatus;
  /** True for a headquarters. */
  hq: boolean;
  /** True for a task force. */
  taskForce: boolean;
  /** True for a feint or dummy. */
  dummy: boolean;
  /** Size of unit, when the code gives one. */
  echelon: { code: string; name: string; mark: string } | null;
  /** The part that picks the icon: six digits (number codes) or six characters (letter codes). */
  entity: string;
}

const IDENTITIES: Record<string, [StandardIdentity, Affiliation]> = {
  '0': ['pending', 'U'],
  '1': ['unknown', 'U'],
  '2': ['assumed friend', 'F'],
  '3': ['friend', 'F'],
  '4': ['neutral', 'N'],
  '5': ['suspect', 'H'],
  '6': ['hostile', 'H'],
};

const SYMBOL_SETS: Record<string, string> = {
  '01': 'Air',
  '02': 'Air missile',
  '05': 'Space',
  '06': 'Space missile',
  '10': 'Land unit',
  '11': 'Land civilian unit or organisation',
  '15': 'Land equipment',
  '20': 'Land installation',
  '25': 'Control measure',
  '27': 'Dismounted individual',
  '30': 'Sea surface',
  '35': 'Sea subsurface',
  '36': 'Mine warfare',
  '40': 'Activity or event',
  '45': 'Atmosphere',
  '46': 'Oceanography',
  '47': 'Meteorological space',
  '50': 'Signals intelligence, space',
  '51': 'Signals intelligence, air',
  '52': 'Signals intelligence, land',
  '53': 'Signals intelligence, sea surface',
  '54': 'Signals intelligence, subsurface',
  '60': 'Cyberspace',
};

const NUMBER_STATUS: Record<string, SymbolStatus> = {
  '0': 'present',
  '1': 'planned',
  '2': 'fully capable',
  '3': 'damaged',
  '4': 'destroyed',
  '5': 'full to capacity',
};

// [code, name, mark, 2525C letter]
const ECHELON_TABLE: [string, string, string, string][] = [
  ['11', 'Team or crew', 'Ø', 'A'],
  ['12', 'Squad', '●', 'B'],
  ['13', 'Section', '●●', 'C'],
  ['14', 'Platoon or detachment', '●●●', 'D'],
  ['15', 'Company, battery or troop', 'I', 'E'],
  ['16', 'Battalion or squadron', 'II', 'F'],
  ['17', 'Regiment or group', 'III', 'G'],
  ['18', 'Brigade', 'X', 'H'],
  ['21', 'Division', 'XX', 'I'],
  ['22', 'Corps', 'XXX', 'J'],
  ['23', 'Army', 'XXXX', 'K'],
  ['24', 'Army group or front', 'XXXXX', 'L'],
  ['25', 'Region or theatre', 'XXXXXX', 'M'],
  ['26', 'Command', '++', 'N'],
];

const LETTER_IDENTITIES: Record<string, [StandardIdentity, Affiliation, boolean]> = {
  P: ['pending', 'U', false],
  U: ['unknown', 'U', false],
  A: ['assumed friend', 'F', false],
  F: ['friend', 'F', false],
  N: ['neutral', 'N', false],
  S: ['suspect', 'H', false],
  H: ['hostile', 'H', false],
  G: ['pending', 'U', true],
  W: ['unknown', 'U', true],
  M: ['assumed friend', 'F', true],
  D: ['friend', 'F', true],
  L: ['neutral', 'N', true],
  // Joker and faker: friendly forces playing suspect and hostile on exercise.
  J: ['suspect', 'H', true],
  K: ['hostile', 'H', true],
};

const DIMENSIONS: Record<string, string> = {
  P: 'Space',
  A: 'Air',
  G: 'Land',
  S: 'Sea surface',
  U: 'Sea subsurface',
  F: 'Special operations forces',
  X: 'Other',
  Z: 'Unknown',
};

const LETTER_STATUS: Record<string, SymbolStatus> = {
  P: 'present',
  A: 'planned',
  C: 'fully capable',
  D: 'damaged',
  X: 'destroyed',
  F: 'full to capacity',
};

/**
 * Reads the structural fields of a symbol identification code. Returns null when the text is
 * neither a number-based code (20 digits, or 30 for 2525E) nor a 15-character letter-based code.
 */
export function readSidc(sidc: string): SidcInfo | null {
  const code = String(sidc).trim();
  if (/^(\d{20}|\d{30})$/.test(code)) return readNumber(code);
  if (/^[A-Z*-]{15}$/i.test(code)) return readLetter(code.toUpperCase().replaceAll('*', '-'));
  return null;
}

function readNumber(code: string): SidcInfo {
  const [identity, affiliation] = IDENTITIES[code[3]!] ?? IDENTITIES['1']!;
  const symbolSet = code.slice(4, 6);
  const flags = Number(code[7]);
  const row = ECHELON_TABLE.find((e) => e[0] === code.slice(8, 10));
  return {
    format: 'number',
    identity,
    affiliation,
    context: code[2] === '1' ? 'exercise' : code[2] === '2' ? 'simulation' : 'reality',
    symbolSet,
    symbolSetName: SYMBOL_SETS[symbolSet] ?? `Symbol set ${symbolSet}`,
    status: NUMBER_STATUS[code[6]!] ?? 'present',
    // The digit is a set of three flags: 1 feint or dummy, 2 headquarters, 4 task force.
    dummy: (flags & 1) !== 0,
    hq: (flags & 2) !== 0,
    taskForce: (flags & 4) !== 0,
    echelon: row ? { code: row[0], name: row[1], mark: row[2] } : null,
    entity: code.slice(10, 16),
  };
}

function readLetter(code: string): SidcInfo {
  const [identity, affiliation, exercise] = LETTER_IDENTITIES[code[1]!] ?? LETTER_IDENTITIES['U']!;
  const flag = code[10]!;
  const row = ECHELON_TABLE.find((e) => e[3] === code[11]);
  return {
    format: 'letter',
    identity,
    affiliation,
    context: exercise ? 'exercise' : 'reality',
    symbolSet: code[2]!,
    symbolSetName: DIMENSIONS[code[2]!] ?? 'Unknown',
    status: LETTER_STATUS[code[3]!] ?? 'present',
    hq: 'ABCD'.includes(flag),
    taskForce: 'BDEG'.includes(flag),
    dummy: 'CDFG'.includes(flag),
    echelon: row ? { code: row[0], name: row[1], mark: row[2] } : null,
    entity: code.slice(4, 10),
  };
}
