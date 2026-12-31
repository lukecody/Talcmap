// The "simple" unit set: everything the unit builder can make by picking a side, an arm and a
// size. A simple unit is described by a short descriptor, and every descriptor maps to exactly one
// 20-digit APP-6D / MIL-STD-2525D code and back. Boards store the code, never the descriptor.
//
// The wording here is the prototype's and is shown to users. Keep it plain and British.

/** Side: friendly, hostile (shown as "Enemy"), neutral or unknown. */
export type Affiliation = 'F' | 'H' | 'N' | 'U';

/** Arm of service, which picks the icon inside the frame. */
export type Arm = 'inf' | 'mech' | 'armour' | 'recce' | 'arty' | 'eng' | 'at' | 'med' | 'log';

/** Size of unit, which picks the mark above the frame. */
export type Echelon = 'sec' | 'pl' | 'coy' | 'bn' | 'regt' | 'bde';

/** A unit from the simple set, as picked in the builder or read from a typed description. */
export interface UnitDescriptor {
  /** Side. */
  a: Affiliation;
  /** Arm. */
  fn: Arm;
  /** Size. A symbol with no size mark when absent. */
  ech?: Echelon;
  /** True for the headquarters of the unit. */
  hq?: boolean;
  /** True when the unit is planned or expected rather than there now. */
  planned?: boolean;
}

/** What the builder knows about a side. */
export interface AffiliationInfo {
  /** Name shown to users. */
  name: string;
  /** Frame shape for land units. */
  shape: string;
  /** Frame colour in words. */
  colour: string;
  /** Frame fill as a CSS colour. */
  fill: string;
  /** Standard identity digit in a number-based code. */
  identity: string;
}

/** What the builder knows about an arm. */
export interface ArmInfo {
  /** Name shown to users. */
  name: string;
  /** The word used in a title, for example `tank` in "Enemy tank troop". */
  adj: string;
  /** What the icon looks like. */
  icon: string;
  /** What the arm does, in one sentence. */
  does: string;
  /** Six-digit entity code in a number-based code (symbol set 10, land unit). */
  entity: string;
  /** Six-character function id in a letter-based 2525C code. */
  letter: string;
}

/** What the builder knows about a size of unit. */
export interface EchelonInfo {
  /** The mark drawn above the frame. */
  mark: string;
  /** Generic name. British names vary by arm: see {@link echName}. */
  name: string;
  /** Rough strength in words. */
  size: string;
  /** Two-digit echelon amplifier in a number-based code. */
  amplifier: string;
  /** Echelon letter in a letter-based 2525C code. */
  letter: string;
}

/** The four sides. */
export const AFFILIATIONS: Readonly<Record<Affiliation, AffiliationInfo>> = {
  F: { name: 'Friendly', shape: 'Rectangle', colour: 'blue', fill: '#80e0ff', identity: '3' },
  H: { name: 'Enemy', shape: 'Diamond', colour: 'red', fill: '#ff8080', identity: '6' },
  N: { name: 'Neutral', shape: 'Square', colour: 'green', fill: '#aaffaa', identity: '4' },
  U: { name: 'Unknown', shape: 'Clover', colour: 'yellow', fill: '#ffff80', identity: '1' },
};

/** The nine arms. */
export const ARMS: Readonly<Record<Arm, ArmInfo>> = {
  inf: {
    name: 'Infantry',
    adj: 'infantry',
    icon: 'Crossed diagonals',
    does: 'Soldiers who fight on foot.',
    entity: '121100',
    letter: 'UCI---',
  },
  mech: {
    name: 'Mechanised infantry',
    adj: 'mechanised infantry',
    icon: 'Crossed diagonals with an oval',
    does: 'Infantry carried in armoured vehicles they can fight from.',
    entity: '121102',
    letter: 'UCIZ--',
  },
  armour: {
    name: 'Armour',
    adj: 'tank',
    icon: 'Oval, like a track seen from the side',
    does: 'Tanks.',
    entity: '120500',
    letter: 'UCA---',
  },
  recce: {
    name: 'Reconnaissance',
    adj: 'reconnaissance',
    icon: 'Single diagonal',
    does: 'Finds and reports the enemy, usually ahead of the main force.',
    entity: '121300',
    letter: 'UCR---',
  },
  arty: {
    name: 'Artillery',
    adj: 'artillery',
    icon: 'Solid dot',
    does: 'Indirect fire: guns hitting targets they cannot see.',
    entity: '130300',
    letter: 'UCF---',
  },
  eng: {
    name: 'Engineer',
    adj: 'engineer',
    icon: 'Bridge-shaped bar',
    does: 'Builds and breaches obstacles, bridges and minefields.',
    entity: '140700',
    letter: 'UCE---',
  },
  at: {
    name: 'Anti-tank',
    adj: 'anti-tank',
    icon: 'Upturned V',
    does: 'Weapons made to destroy armoured vehicles.',
    entity: '120400',
    letter: 'UCAA--',
  },
  med: {
    name: 'Medical',
    adj: 'medical',
    icon: 'Cross',
    does: 'Treats casualties and moves them to care.',
    entity: '161300',
    letter: 'USM---',
  },
  log: {
    name: 'Logistics',
    adj: 'logistics',
    icon: 'Bar across the bottom',
    does: 'Brings food, fuel and ammunition forward.',
    entity: '163400',
    letter: 'USS---',
  },
};

/** The six sizes, smallest first. */
export const ECHELONS: Readonly<Record<Echelon, EchelonInfo>> = {
  sec: { mark: '●●', name: 'Section', size: 'about 8 to 10 people', amplifier: '13', letter: 'C' },
  pl: { mark: '●●●', name: 'Platoon', size: 'about 30 people', amplifier: '14', letter: 'D' },
  coy: {
    mark: 'I',
    name: 'Company',
    size: 'about 100 to 150 people',
    amplifier: '15',
    letter: 'E',
  },
  bn: {
    mark: 'II',
    name: 'Battalion',
    size: 'about 500 to 700 people',
    amplifier: '16',
    letter: 'F',
  },
  regt: {
    mark: 'III',
    name: 'Regiment',
    size: 'a group of several battalions',
    amplifier: '17',
    letter: 'G',
  },
  bde: {
    mark: 'X',
    name: 'Brigade',
    size: 'about 3,000 to 5,000 people',
    amplifier: '18',
    letter: 'H',
  },
};

const AFFILIATION_KEYS = Object.keys(AFFILIATIONS) as Affiliation[];
const ARM_KEYS = Object.keys(ARMS) as Arm[];
const ECHELON_KEYS = Object.keys(ECHELONS) as Echelon[];

/** True when the value is one of the four side codes. */
export function isAffiliation(v: unknown): v is Affiliation {
  return typeof v === 'string' && Object.hasOwn(AFFILIATIONS, v);
}

/** True when the value is one of the nine arm codes. */
export function isArm(v: unknown): v is Arm {
  return typeof v === 'string' && Object.hasOwn(ARMS, v);
}

/** True when the value is one of the six size codes. */
export function isEchelon(v: unknown): v is Echelon {
  return typeof v === 'string' && Object.hasOwn(ECHELONS, v);
}

/**
 * The British name for a size of unit, which depends on the arm: an armoured or reconnaissance
 * platoon is a troop, an artillery company is a battery, and so on. Lower case.
 */
export function echName(fn: Arm, ech: Echelon): string {
  const horse = fn === 'armour' || fn === 'recce';
  if (ech === 'pl') return horse ? 'troop' : 'platoon';
  if (ech === 'coy') return fn === 'arty' ? 'battery' : horse ? 'squadron' : 'company';
  if (ech === 'bn') return fn === 'inf' || fn === 'mech' ? 'battalion' : 'regiment';
  if (ech === 'regt') return 'group';
  return ECHELONS[ech].name.toLowerCase();
}

/**
 * The 20-digit number-based code (APP-6D / MIL-STD-2525D) for a simple unit:
 * version 10, reality, standard identity, symbol set 10 (land unit), status, headquarters flag,
 * echelon, six-digit entity, and no modifiers.
 */
export function descriptorToSidc(d: UnitDescriptor): string {
  const identity = AFFILIATIONS[d.a].identity;
  const status = d.planned ? '1' : '0';
  const hq = d.hq ? '2' : '0';
  const amplifier = d.ech ? ECHELONS[d.ech].amplifier : '00';
  return `100${identity}10${status}${hq}${amplifier}${ARMS[d.fn].entity}0000`;
}

/**
 * The simple unit a code stands for, or null when the code says anything the simple set cannot
 * (another symbol set, an exercise context, a modifier, a task force and so on). It reads both
 * number-based codes and the letter-based 2525C codes the prototype exported, and is the exact
 * inverse of {@link descriptorToSidc}: `hq` and `planned` are only present when true.
 */
export function sidcToDescriptor(sidc: string): UnitDescriptor | null {
  const code = String(sidc).trim();
  if (/^\d{20}$/.test(code)) return fromNumberSidc(code);
  if (/^[A-Z*-]{15}$/i.test(code)) return fromLetterSidc(code.toUpperCase().replaceAll('*', '-'));
  return null;
}

function fromNumberSidc(code: string): UnitDescriptor | null {
  if (code.slice(0, 3) !== '100' || code.slice(4, 6) !== '10' || code.slice(16) !== '0000') {
    return null;
  }
  const a = AFFILIATION_KEYS.find((k) => AFFILIATIONS[k].identity === code[3]);
  const fn = ARM_KEYS.find((k) => ARMS[k].entity === code.slice(10, 16));
  const amplifier = code.slice(8, 10);
  const ech = ECHELON_KEYS.find((k) => ECHELONS[k].amplifier === amplifier);
  const status = code[6];
  const hq = code[7];
  if (!a || !fn) return null;
  if (!ech && amplifier !== '00') return null;
  if ((status !== '0' && status !== '1') || (hq !== '0' && hq !== '2')) return null;
  return build(a, fn, ech, hq === '2', status === '1');
}

function fromLetterSidc(code: string): UnitDescriptor | null {
  if (code[0] !== 'S' || code[2] !== 'G' || code.slice(12) !== '---') return null;
  const a = AFFILIATION_KEYS.find((k) => k === code[1]);
  const fn = ARM_KEYS.find((k) => ARMS[k].letter === code.slice(4, 10));
  const ech = ECHELON_KEYS.find((k) => ECHELONS[k].letter === code[11]);
  const status = code[3];
  const hq = code[10];
  if (!a || !fn) return null;
  if (!ech && code[11] !== '-') return null;
  if ((status !== 'P' && status !== 'A') || (hq !== '-' && hq !== 'A')) return null;
  return build(a, fn, ech, hq === 'A', status === 'A');
}

function build(
  a: Affiliation,
  fn: Arm,
  ech: Echelon | undefined,
  hq: boolean,
  planned: boolean,
): UnitDescriptor {
  const d: UnitDescriptor = { a, fn };
  if (ech) d.ech = ech;
  if (hq) d.hq = true;
  if (planned) d.planned = true;
  return d;
}

/**
 * The 15-character letter-based MIL-STD-2525C code for a simple unit, as the prototype showed and
 * exported. Still useful for older GIS tools that do not read number-based codes.
 */
export function letterSidc(d: UnitDescriptor): string {
  const status = d.planned ? 'A' : 'P';
  const echelon = d.ech ? ECHELONS[d.ech].letter : '-';
  return `S${d.a}G${status}${ARMS[d.fn].letter}${d.hq ? 'A' : '-'}${echelon}---`;
}

/** Every unit in the simple set: 4 sides x 9 arms x 6 sizes x headquarters x planned (864). */
export function allSimpleUnits(): UnitDescriptor[] {
  const out: UnitDescriptor[] = [];
  for (const a of AFFILIATION_KEYS) {
    for (const fn of ARM_KEYS) {
      for (const ech of ECHELON_KEYS) {
        for (const hq of [false, true]) {
          for (const planned of [false, true]) out.push(build(a, fn, ech, hq, planned));
        }
      }
    }
  }
  return out;
}
