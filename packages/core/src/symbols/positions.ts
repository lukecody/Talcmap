// The positional parts of a number-based symbol code: the digits that mean the same thing in
// every symbol (which edition, real or exercise, whose side, which symbol set, status,
// headquarters / task force / dummy, and size or mobility). The name packages do not carry these
// tables, so they are written here by hand and cross-checked against milsymbol in the tests.
//
// The wording is shown to users: plain, short and British. `meaning` says what the value means;
// `shows` says how to spot it in the drawn symbol.

import type { Affiliation } from './descriptor.js';

/** The parts of a 20-digit code, in reading order. */
export type SidcPartId =
  | 'version'
  | 'context'
  | 'identity'
  | 'symbolSet'
  | 'status'
  | 'hq'
  | 'amplifier'
  | 'entity'
  | 'modifier1'
  | 'modifier2';

/** Where one part sits in the code. */
export interface SidcPartLayout {
  /** Which part. */
  id: SidcPartId;
  /** The standard's name for it. */
  label: string;
  /** The same in plain words. */
  plain: string;
  /** Offset of its first digit, counting from 0. */
  start: number;
  /** How many digits it has. */
  length: number;
}

/** The ten parts of a 20-digit code. */
export const SIDC_LAYOUT: readonly SidcPartLayout[] = [
  { id: 'version', label: 'Version', plain: 'Which edition of the standard', start: 0, length: 2 },
  { id: 'context', label: 'Context', plain: 'Real, exercise or simulation', start: 2, length: 1 },
  { id: 'identity', label: 'Standard identity', plain: 'Whose side', start: 3, length: 1 },
  { id: 'symbolSet', label: 'Symbol set', plain: 'What kind of thing', start: 4, length: 2 },
  { id: 'status', label: 'Status', plain: 'There now, planned, or its condition', start: 6, length: 1 },
  {
    id: 'hq',
    label: 'Headquarters, task force, dummy',
    plain: 'Headquarters, task force or dummy',
    start: 7,
    length: 1,
  },
  { id: 'amplifier', label: 'Echelon or mobility', plain: 'Size, or how it moves', start: 8, length: 2 },
  { id: 'entity', label: 'Entity', plain: 'What it is', start: 10, length: 6 },
  { id: 'modifier1', label: 'Modifier 1', plain: 'Extra detail, top of the icon', start: 16, length: 2 },
  { id: 'modifier2', label: 'Modifier 2', plain: 'Extra detail, bottom of the icon', start: 18, length: 2 },
]; // prettier-ignore

/** The digits of a number-based code, part by part. */
export interface SidcFields {
  /** Digits 1-2. */
  version: string;
  /** Digit 3. */
  context: string;
  /** Digit 4. */
  identity: string;
  /** Digits 5-6. */
  symbolSet: string;
  /** Digit 7. */
  status: string;
  /** Digit 8. */
  hq: string;
  /** Digits 9-10. */
  amplifier: string;
  /** Digits 11-16. */
  entity: string;
  /** Digits 17-18. */
  modifier1: string;
  /** Digits 19-20. */
  modifier2: string;
  /** Digits 21-30 of a MIL-STD-2525E code, or an empty string. */
  extra: string;
}

/** True for text that is a number-based code: 20 digits, or 30 for MIL-STD-2525E. */
export function isNumberSidc(sidc: string): boolean {
  return /^(\d{20}|\d{30})$/.test(sidc);
}

/** True for text shaped like a 15-character letter-based code (APP-6B, MIL-STD-2525C). */
export function isLetterSidc(sidc: string): boolean {
  return /^[A-Z][A-Z*-]{14}$/i.test(sidc) && !/^\d+$/.test(sidc);
}

/** Splits a number-based code into its parts. Null when the text is not one. */
export function splitSidc(sidc: string): SidcFields | null {
  const code = String(sidc).trim();
  if (!isNumberSidc(code)) return null;
  return {
    version: code.slice(0, 2),
    context: code[2]!,
    identity: code[3]!,
    symbolSet: code.slice(4, 6),
    status: code[6]!,
    hq: code[7]!,
    amplifier: code.slice(8, 10),
    entity: code.slice(10, 16),
    modifier1: code.slice(16, 18),
    modifier2: code.slice(18, 20),
    extra: code.slice(20),
  };
}

/** Puts the parts back together. */
export function joinSidc(fields: SidcFields): string {
  return (
    fields.version +
    fields.context +
    fields.identity +
    fields.symbolSet +
    fields.status +
    fields.hq +
    fields.amplifier +
    fields.entity +
    fields.modifier1 +
    fields.modifier2 +
    fields.extra
  );
}

/** One value a positional part can take. */
export interface PositionValue {
  /** The digits. */
  code: string;
  /** Name, in the standard's words (APP-6 spelling). */
  name: string;
  /** The MIL-STD-2525 name, where it differs. */
  us?: string;
  /** What it means, in a plain sentence or two. */
  meaning: string;
  /** How it shows in the drawn symbol. */
  shows: string;
}

/** Digits 1-2: which edition of the standard the code follows. */
export const VERSIONS: readonly PositionValue[] = [
  {
    code: '10',
    name: 'APP-6D / MIL-STD-2525D',
    meaning:
      'The code follows the first number-based edition of the standards. This is the usual value.',
    shows: 'Nothing is drawn for it. It tells software how to read the rest.',
  },
  {
    code: '11',
    name: 'MIL-STD-2525D Change 1',
    meaning: 'The code follows the first amendment to MIL-STD-2525D. Read like version 10.',
    shows: 'Nothing is drawn for it.',
  },
  {
    code: '12',
    name: 'Later D-series revision',
    meaning: 'A later revision of the D editions. Talcmap reads it like version 10.',
    shows: 'Nothing is drawn for it.',
  },
  {
    code: '13',
    name: 'MIL-STD-2525E',
    meaning:
      'The code follows MIL-STD-2525E, which added symbols and a 30-digit form with extra fields.',
    shows: 'Nothing is drawn for it, but a few icons differ from the D edition.',
  },
  {
    code: '14',
    name: 'Later E-series revision',
    meaning: 'A later revision of the E edition. Talcmap reads it like version 13.',
    shows: 'Nothing is drawn for it.',
  },
];

/** Digit 3: reality, exercise or simulation. */
export const CONTEXTS: readonly PositionValue[] = [
  {
    code: '0',
    name: 'Reality',
    meaning: 'A real thing in a real operation.',
    shows: 'Nothing extra is drawn.',
  },
  {
    code: '1',
    name: 'Exercise',
    meaning: 'Part of a training exercise, not a real operation.',
    shows: 'A small X beside the top right of the frame.',
  },
  {
    code: '2',
    name: 'Simulation',
    meaning: 'Made by a simulation or wargame rather than reported from the ground.',
    shows: 'A small S beside the top right of the frame.',
  },
];

/** A standard identity, with the frame it is drawn in. */
export interface IdentityValue extends PositionValue {
  /** Which of the four frame shapes it uses. */
  affiliation: Affiliation;
  /** Short name for titles: `Friendly`, `Enemy`. */
  title: string;
  /** True when the frame is drawn with a dashed outline. */
  dashed: boolean;
}

/** Digit 4: whose side it is on. */
export const IDENTITIES: readonly IdentityValue[] = [
  {
    code: '0',
    name: 'Pending',
    title: 'Pending',
    affiliation: 'U',
    dashed: true,
    meaning: 'Seen, but nobody has yet worked out whose it is.',
    shows: 'The yellow unknown frame, with a dashed outline.',
  },
  {
    code: '1',
    name: 'Unknown',
    title: 'Unknown',
    affiliation: 'U',
    dashed: false,
    meaning: 'It has been looked at and it is still not known whose it is.',
    shows: 'A yellow frame shaped like a clover leaf.',
  },
  {
    code: '2',
    name: 'Assumed friend',
    title: 'Assumed friendly',
    affiliation: 'F',
    dashed: true,
    meaning: 'Probably ours or an ally’s, but not confirmed.',
    shows: 'The blue friendly frame, with a dashed outline.',
  },
  {
    code: '3',
    name: 'Friend',
    title: 'Friendly',
    affiliation: 'F',
    dashed: false,
    meaning: 'Ours, or an ally’s.',
    shows: 'A blue frame: a rectangle for land units, a circle for equipment and ships.',
  },
  {
    code: '4',
    name: 'Neutral',
    title: 'Neutral',
    affiliation: 'N',
    dashed: false,
    meaning: 'Neither for us nor against us.',
    shows: 'A green square frame.',
  },
  {
    code: '5',
    name: 'Suspect',
    us: 'Suspect / Joker',
    title: 'Suspect',
    affiliation: 'H',
    dashed: true,
    meaning: 'Probably enemy, but not confirmed.',
    shows: 'The red enemy frame, with a dashed outline.',
  },
  {
    code: '6',
    name: 'Hostile',
    us: 'Hostile / Faker',
    title: 'Enemy',
    affiliation: 'H',
    dashed: false,
    meaning: 'Enemy.',
    shows: 'A red frame with pointed corners: a diamond for land units and equipment.',
  },
];

/** What kind of frame a symbol set is drawn in. */
export type FrameDomain =
  | 'land-unit'
  | 'land-equipment'
  | 'land-installation'
  | 'dismounted'
  | 'air'
  | 'space'
  | 'sea-surface'
  | 'subsurface'
  | 'activity'
  | 'none';

/** A symbol set. */
export interface SymbolSetValue extends PositionValue {
  /** The frame its symbols are drawn in. */
  domain: FrameDomain;
  /** What digits 9-10 mean in this set. */
  amplifier: 'echelon' | 'mobility' | 'array' | 'leadership' | 'none';
  /** True when the headquarters, task force and dummy digit applies. */
  hq: boolean;
  /** Singular noun for titles: `land unit`. */
  noun: string;
}

/** Digits 5-6: the symbol set, which says what kind of thing it is. */
export const SYMBOL_SETS: readonly SymbolSetValue[] = [
  {
    code: '01',
    name: 'Air',
    noun: 'aircraft',
    domain: 'air',
    amplifier: 'none',
    hq: false,
    meaning: 'Something flying: aeroplanes, helicopters, drones and balloons.',
    shows: 'A frame that is open at the bottom, as if looking up at the sky.',
  },
  {
    code: '02',
    name: 'Air missile',
    noun: 'air missile',
    domain: 'air',
    amplifier: 'none',
    hq: false,
    meaning: 'A missile in flight.',
    shows: 'An air frame, open at the bottom, with a missile icon.',
  },
  {
    code: '05',
    name: 'Space',
    noun: 'space object',
    domain: 'space',
    amplifier: 'none',
    hq: false,
    meaning: 'Something in space: satellites, space stations and spacecraft.',
    shows: 'An air frame, open at the bottom, with a black bar across the top.',
  },
  {
    code: '06',
    name: 'Space missile',
    noun: 'space missile',
    domain: 'space',
    amplifier: 'none',
    hq: false,
    meaning: 'A missile travelling through space.',
    shows: 'A space frame with a missile icon.',
  },
  {
    code: '10',
    name: 'Land unit',
    noun: 'land unit',
    domain: 'land-unit',
    amplifier: 'echelon',
    hq: true,
    meaning: 'A body of troops on the ground: infantry, tanks, artillery, engineers and so on.',
    shows: 'A closed frame with the arm’s icon inside and the size mark above.',
  },
  {
    code: '11',
    name: 'Land civilian unit or organisation',
    us: 'Land civilian unit/Organization',
    noun: 'civilian group',
    domain: 'land-unit',
    amplifier: 'echelon',
    hq: true,
    meaning: 'Civilians on the ground: organisations, groups and individuals who are not military.',
    shows: 'A land unit frame. Friendly, neutral and unknown civilians may be filled purple.',
  },
  {
    code: '15',
    name: 'Land equipment',
    noun: 'equipment',
    domain: 'land-equipment',
    amplifier: 'mobility',
    hq: false,
    meaning: 'A single piece of kit rather than a unit: a weapon, a vehicle, a sensor.',
    shows: 'A circle when friendly. A mark under the frame can show how it moves.',
  },
  {
    code: '20',
    name: 'Land installation',
    us: 'Land installations',
    noun: 'installation',
    domain: 'land-installation',
    amplifier: 'none',
    hq: false,
    meaning: 'A fixed place: a factory, a hospital, a base, a power station.',
    shows: 'A land frame with a small solid black bar sitting on top.',
  },
  {
    code: '25',
    name: 'Control measure',
    noun: 'control measure',
    domain: 'none',
    amplifier: 'none',
    hq: false,
    meaning:
      'A mark that organises the plan rather than showing a force: points, lines and areas. Talcmap draws the point symbols from this set.',
    shows: 'No frame. Usually drawn in black, with a letter or shape for the kind of point.',
  },
  {
    code: '27',
    name: 'Dismounted individual',
    us: 'Dismounted individuals',
    noun: 'person on foot',
    domain: 'dismounted',
    amplifier: 'leadership',
    hq: false,
    meaning: 'One person on foot, with their job or weapon.',
    shows: 'A frame of its own: a hexagon when friendly.',
  },
  {
    code: '30',
    name: 'Sea surface',
    noun: 'ship',
    domain: 'sea-surface',
    amplifier: 'array',
    hq: false,
    meaning: 'A ship or boat on the surface of the sea.',
    shows: 'A circle when friendly, like equipment, with a ship icon.',
  },
  {
    code: '35',
    name: 'Sea subsurface',
    noun: 'submarine object',
    domain: 'subsurface',
    amplifier: 'array',
    hq: false,
    meaning: 'Something under the sea: submarines, divers, torpedoes.',
    shows: 'A frame that is open at the top, as if looking down into the water.',
  },
  {
    code: '36',
    name: 'Mine warfare',
    noun: 'sea mine',
    domain: 'subsurface',
    amplifier: 'none',
    hq: false,
    meaning: 'Sea mines and things that look like them on sonar.',
    shows: 'A subsurface frame, open at the top, with a mine icon.',
  },
  {
    code: '40',
    name: 'Activity or event',
    us: 'Activity/Event',
    noun: 'activity',
    domain: 'activity',
    amplifier: 'none',
    hq: false,
    meaning: 'Something that happened or is happening: an incident, a demonstration, a patrol.',
    shows: 'A land frame with a small black block at each corner.',
  },
  {
    code: '50',
    name: 'Signals intelligence, space',
    noun: 'signal source in space',
    domain: 'space',
    amplifier: 'none',
    hq: false,
    meaning: 'A radio or radar signal picked up from something in space.',
    shows: 'A space frame with letters for the kind of signal.',
  },
  {
    code: '51',
    name: 'Signals intelligence, air',
    noun: 'signal source in the air',
    domain: 'air',
    amplifier: 'none',
    hq: false,
    meaning: 'A radio or radar signal picked up from something in the air.',
    shows: 'An air frame with letters for the kind of signal.',
  },
  {
    code: '52',
    name: 'Signals intelligence, land',
    noun: 'signal source on land',
    domain: 'land-equipment',
    amplifier: 'none',
    hq: false,
    meaning: 'A radio or radar signal picked up from something on the ground.',
    shows: 'An equipment frame with letters for the kind of signal.',
  },
  {
    code: '53',
    name: 'Signals intelligence, sea surface',
    noun: 'signal source at sea',
    domain: 'sea-surface',
    amplifier: 'none',
    hq: false,
    meaning: 'A radio or radar signal picked up from a ship.',
    shows: 'A sea surface frame with letters for the kind of signal.',
  },
  {
    code: '54',
    name: 'Signals intelligence, subsurface',
    noun: 'signal source under the sea',
    domain: 'subsurface',
    amplifier: 'none',
    hq: false,
    meaning: 'A signal picked up from something under the sea.',
    shows: 'A subsurface frame with letters for the kind of signal.',
  },
  {
    code: '60',
    name: 'Cyberspace',
    noun: 'cyberspace object',
    domain: 'land-unit',
    amplifier: 'echelon',
    hq: false,
    meaning: 'Something in computer networks rather than on the ground. MIL-STD-2525 only.',
    shows: 'A land frame with one corner blacked in.',
  },
];

/** The frame shape for a domain and side, in words. */
export function frameShape(domain: FrameDomain, affiliation: Affiliation): string {
  if (domain === 'none') return 'No frame';
  if (domain === 'dismounted') {
    return { F: 'Hexagon', H: 'Diamond', N: 'Square', U: 'Clover' }[affiliation];
  }
  const open =
    domain === 'air' || domain === 'space' ? ', open at the bottom' : ', open at the top';
  const flying = domain === 'air' || domain === 'space' || domain === 'subsurface';
  if (flying) {
    if (affiliation === 'F') return `Rounded arch${open}`;
    if (affiliation === 'H') return `Pointed arch${open}`;
    if (affiliation === 'N') return `Square${open}`;
    return `Clover${open}`;
  }
  if (affiliation === 'H') return 'Diamond';
  if (affiliation === 'N') return 'Square';
  if (affiliation === 'U') return 'Clover';
  return domain === 'land-equipment' || domain === 'sea-surface' ? 'Circle' : 'Rectangle';
}

/** Digit 7: status. */
export const STATUSES: readonly PositionValue[] = [
  {
    code: '0',
    name: 'Present',
    meaning: 'It is there now.',
    shows: 'A solid outline.',
  },
  {
    code: '1',
    name: 'Planned or anticipated',
    us: 'Planned/Anticipated/Suspect',
    meaning: 'Planned or expected, not there yet. Also used for a place it is thought to be.',
    shows: 'A dashed outline.',
  },
  {
    code: '2',
    name: 'Present, fully capable',
    us: 'Present/Fully capable',
    meaning: 'There now and able to do its whole job.',
    shows: 'A green bar under the frame.',
  },
  {
    code: '3',
    name: 'Present, damaged',
    us: 'Present/Damaged',
    meaning: 'There now, but damaged and less capable.',
    shows: 'A yellow bar under the frame.',
  },
  {
    code: '4',
    name: 'Present, destroyed',
    us: 'Present/Destroyed',
    meaning: 'Destroyed where it stands.',
    shows: 'A red bar under the frame.',
  },
  {
    code: '5',
    name: 'Present, full to capacity',
    us: 'Present/Full to capacity',
    meaning: 'There now and full: a hospital with no free beds, a store with no room left.',
    shows: 'A blue bar under the frame.',
  },
];

/** Digit 8: headquarters, task force and feint/dummy, in every combination. */
export const HQ_VALUES: readonly PositionValue[] = [
  {
    code: '0',
    name: 'None',
    us: 'Unknown',
    meaning: 'An ordinary unit: not a headquarters, a task force or a dummy.',
    shows: 'Nothing extra is drawn.',
  },
  {
    code: '1',
    name: 'Feint or dummy',
    us: 'Feint/Dummy',
    meaning: 'A feint or a dummy: something meant to deceive the other side.',
    shows: 'A dotted roof like an upturned V over the frame.',
  },
  {
    code: '2',
    name: 'Headquarters',
    meaning: 'The headquarters of the unit, where it is commanded from.',
    shows: 'A staff: a line down from the bottom left corner. Its foot marks the exact location.',
  },
  {
    code: '3',
    name: 'Feint or dummy headquarters',
    us: 'Feint/Dummy Headquarters',
    meaning: 'A dummy headquarters, set up to deceive.',
    shows: 'A staff down from the frame and a dotted roof over it.',
  },
  {
    code: '4',
    name: 'Task force',
    meaning: 'A task force: units from different places grouped for one job.',
    shows: 'A square bracket over the top of the frame, around the size mark.',
  },
  {
    code: '5',
    name: 'Feint or dummy task force',
    us: 'Feint/Dummy Task Force',
    meaning: 'A dummy task force, set up to deceive.',
    shows: 'A bracket over the frame and a dotted roof over that.',
  },
  {
    code: '6',
    name: 'Task force headquarters',
    meaning: 'The headquarters of a task force.',
    shows: 'A staff down from the frame and a bracket over the top.',
  },
  {
    code: '7',
    name: 'Feint or dummy task force headquarters',
    us: 'Feint/Dummy Task Force Headquarters',
    meaning: 'A dummy task force headquarters, set up to deceive.',
    shows: 'A staff, a bracket and a dotted roof.',
  },
];

/** A size of unit, or a mobility or towed-array mark. */
export interface AmplifierValue extends PositionValue {
  /** What kind of amplifier it is. */
  kind: 'echelon' | 'mobility' | 'array' | 'leadership';
  /** The mark drawn, where it can be written as text. */
  mark: string;
}

/** Digits 9-10: echelon for units, mobility for equipment, towed array for ships. */
export const AMPLIFIERS: readonly AmplifierValue[] = [
  {
    code: '11',
    kind: 'echelon',
    mark: 'Ø',
    name: 'Team or crew',
    us: 'Team/Crew',
    meaning: 'The smallest group: a fire team of about 4, or the crew of one vehicle or weapon.',
    shows: 'A circle with a slash through it above the frame.',
  },
  {
    code: '12',
    kind: 'echelon',
    mark: '●',
    name: 'Squad',
    meaning: 'About 8 to 10 people in armies that use squads. Smaller than a section in APP-6.',
    shows: 'One dot above the frame.',
  },
  {
    code: '13',
    kind: 'echelon',
    mark: '●●',
    name: 'Section',
    meaning: 'About 8 to 10 people, led by a corporal in the British Army.',
    shows: 'Two dots above the frame.',
  },
  {
    code: '14',
    kind: 'echelon',
    mark: '●●●',
    name: 'Platoon or troop',
    us: 'Platoon/Detachment',
    meaning: 'About 30 people: three sections and a small headquarters.',
    shows: 'Three dots above the frame.',
  },
  {
    code: '15',
    kind: 'echelon',
    mark: 'I',
    name: 'Company, squadron or battery',
    us: 'Company/Battery/Troop',
    meaning: 'About 100 to 150 people: usually three platoons or troops.',
    shows: 'One upright stroke above the frame.',
  },
  {
    code: '16',
    kind: 'echelon',
    mark: 'II',
    name: 'Battalion or regiment',
    us: 'Battalion/Squadron',
    meaning: 'About 500 to 700 people: several companies under a lieutenant colonel.',
    shows: 'Two upright strokes above the frame.',
  },
  {
    code: '17',
    kind: 'echelon',
    mark: 'III',
    name: 'Regiment or group',
    us: 'Regiment/Group',
    meaning: 'A group of several battalions.',
    shows: 'Three upright strokes above the frame.',
  },
  {
    code: '18',
    kind: 'echelon',
    mark: 'X',
    name: 'Brigade',
    meaning: 'About 3,000 to 5,000 people: several battalions with their own support.',
    shows: 'One X above the frame.',
  },
  {
    code: '21',
    kind: 'echelon',
    mark: 'XX',
    name: 'Division',
    meaning: 'About 10,000 to 20,000 people: several brigades.',
    shows: 'Two Xs above the frame.',
  },
  {
    code: '22',
    kind: 'echelon',
    mark: 'XXX',
    name: 'Corps',
    us: 'Corps/MEF',
    meaning: 'Two or more divisions.',
    shows: 'Three Xs above the frame.',
  },
  {
    code: '23',
    kind: 'echelon',
    mark: 'XXXX',
    name: 'Army',
    meaning: 'Two or more corps.',
    shows: 'Four Xs above the frame.',
  },
  {
    code: '24',
    kind: 'echelon',
    mark: 'XXXXX',
    name: 'Army group or front',
    us: 'Army Group/Front',
    meaning: 'Two or more armies.',
    shows: 'Five Xs above the frame.',
  },
  {
    code: '25',
    kind: 'echelon',
    mark: 'XXXXXX',
    name: 'Region or theatre',
    us: 'Region/Theater',
    meaning: 'Every force in a whole theatre of operations.',
    shows: 'Six Xs above the frame.',
  },
  {
    code: '26',
    kind: 'echelon',
    mark: '++',
    name: 'Command',
    meaning: 'A command: a grouping above the fighting formations.',
    shows: 'Two plus signs above the frame.',
  },
  {
    code: '31',
    kind: 'mobility',
    mark: '',
    name: 'Wheeled, limited cross-country',
    us: 'Wheeled limited cross country',
    meaning: 'Moves on wheels and is best kept to roads and tracks.',
    shows: 'A line under the frame with a small circle at each end.',
  },
  {
    code: '32',
    kind: 'mobility',
    mark: '',
    name: 'Wheeled, cross-country',
    us: 'Wheeled cross country',
    meaning: 'Moves on wheels and can leave the road.',
    shows: 'A line under the frame with three small circles.',
  },
  {
    code: '33',
    kind: 'mobility',
    mark: '',
    name: 'Tracked',
    meaning: 'Moves on tracks, like a tank.',
    shows: 'A flat oval, like a track, under the frame.',
  },
  {
    code: '34',
    kind: 'mobility',
    mark: '',
    name: 'Wheeled and tracked',
    us: 'Wheeled and tracked combination',
    meaning: 'A half-track: wheels at the front, tracks at the back.',
    shows: 'A track with a wheel beside it under the frame.',
  },
  {
    code: '35',
    kind: 'mobility',
    mark: '',
    name: 'Towed',
    meaning: 'Pulled by another vehicle.',
    shows: 'A line under the frame with a small circle at each end, drawn close in.',
  },
  {
    code: '36',
    kind: 'mobility',
    mark: '',
    name: 'Rail',
    meaning: 'Moves by railway.',
    shows: 'A line under the frame with pairs of small wheels.',
  },
  {
    code: '37',
    kind: 'mobility',
    mark: '',
    name: 'Pack animals',
    meaning: 'Carried by mules, horses or other animals.',
    shows: 'Two upturned V shapes under the frame.',
  },
  {
    code: '41',
    kind: 'mobility',
    mark: '',
    name: 'Over snow',
    us: 'Over snow (prime mover)',
    meaning: 'A vehicle made to travel over snow.',
    shows: 'A line under the frame that curls up at one end, like a ski.',
  },
  {
    code: '42',
    kind: 'mobility',
    mark: '',
    name: 'Sled',
    meaning: 'Pulled on a sledge.',
    shows: 'A line under the frame that curls up at both ends.',
  },
  {
    code: '51',
    kind: 'mobility',
    mark: '',
    name: 'Barge',
    meaning: 'Carried by barge on water.',
    shows: 'A shallow hull shape under the frame.',
  },
  {
    code: '52',
    kind: 'mobility',
    mark: '',
    name: 'Amphibious',
    meaning: 'Can swim as well as drive.',
    shows: 'A wavy line under the frame.',
  },
  {
    code: '61',
    kind: 'array',
    mark: '',
    name: 'Short towed array',
    meaning: 'A ship or submarine towing a short line of sonar sensors.',
    shows: 'A line under the frame with a small square at each end.',
  },
  {
    code: '62',
    kind: 'array',
    mark: '',
    name: 'Long towed array',
    us: 'Long towed Array',
    meaning: 'A ship or submarine towing a long line of sonar sensors.',
    shows: 'A line under the frame with several small squares along it.',
  },
  {
    code: '71',
    kind: 'leadership',
    mark: '',
    name: 'Leader',
    us: 'Leader Individual',
    meaning: 'The person in charge.',
    shows: 'An upturned V above the frame.',
  },
  {
    code: '72',
    kind: 'leadership',
    mark: '',
    name: 'Deputy',
    us: 'Deputy Individual',
    meaning: 'The second in command.',
    shows: 'A double upturned V above the frame.',
  },
];

/** The value meaning "nothing given" for digits 9-10. */
export const NO_AMPLIFIER: AmplifierValue = {
  code: '00',
  kind: 'echelon',
  mark: '',
  name: 'Not given',
  us: 'Unspecified',
  meaning: 'No size or mobility is given.',
  shows: 'Nothing is drawn above or below the frame.',
};

const find = <T extends PositionValue>(list: readonly T[], code: string): T | undefined =>
  list.find((value) => value.code === code);

/** The edition a version code stands for, or undefined. */
export const versionValue = (code: string): PositionValue | undefined => find(VERSIONS, code);
/** The context a digit stands for, or undefined. */
export const contextValue = (code: string): PositionValue | undefined => find(CONTEXTS, code);
/** The standard identity a digit stands for, or undefined. */
export const identityValue = (code: string): IdentityValue | undefined => find(IDENTITIES, code);
/** The symbol set two digits stand for, or undefined. */
export const symbolSetValue = (code: string): SymbolSetValue | undefined => find(SYMBOL_SETS, code);
/** The status a digit stands for, or undefined. */
export const statusValue = (code: string): PositionValue | undefined => find(STATUSES, code);
/** The headquarters, task force and dummy combination a digit stands for, or undefined. */
export const hqValue = (code: string): PositionValue | undefined => find(HQ_VALUES, code);
/** The echelon, mobility or array mark two digits stand for, or undefined. */
export const amplifierValue = (code: string): AmplifierValue | undefined =>
  code === '00' ? NO_AMPLIFIER : find(AMPLIFIERS, code);

/** True when the edition is one of the E series, whose icons and modifiers differ a little. */
export function isEditionE(version: string): boolean {
  return version === '13' || version === '14';
}
