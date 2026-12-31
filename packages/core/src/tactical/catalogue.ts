// The catalogue of tactical graphics: every type Talcmap can draw, with its plain-English
// explanation, its standard codes, how it is drawn and which generator makes its shape. This file
// is data only (no geometry), so a viewer can name and explain a graphic without the generators.
//
// The `type` string is ours and is what boards store. It never changes. The APP-6 / MIL-STD-2525
// codes are looked up from it, because the standards renumber between editions.

import type { GraphicTypeDef } from '../doc/graphics.js';
import { BUILT_IN_GRAPHIC_TYPES, registerGraphicType } from '../doc/graphics.js';
import type { ShapeOptions } from './shapes.js';

/** The headings graphics are grouped under in the palette. */
export const TACTICAL_GROUPS = [
  { id: 'lines', name: 'Lines' },
  { id: 'areas', name: 'Areas' },
  { id: 'manoeuvre', name: 'Manoeuvre' },
  { id: 'fires', name: 'Fires' },
  { id: 'obstacles', name: 'Obstacles' },
  { id: 'tasks', name: 'Tasks' },
  { id: 'points', name: 'Points' },
] as const;

/** A palette group id. */
export type TacticalGroup = (typeof TACTICAL_GROUPS)[number]['id'];

/**
 * How a graphic's control points are placed and what they mean.
 *
 * - `line`: any number of points along a line, two or more.
 * - `area`: any number of points round an edge, three or more.
 * - `axis`: a centre line from tail to tip, then one last point that sets the head's size.
 * - `bar`: two points that make a bar (or an opening), then a third off to one side for depth.
 * - `hook`: arrow tip, the far end of its shaft, then the end of the half-circle.
 * - `two`: two points.
 * - `fan`: one point, then two more out from it.
 * - `four`: two ends of a base line, then the tip of the arrow from each.
 * - `flanks`: the two outer tips, then the two inner ends.
 * - `turn`: tail, tip, then a point on the side the curve bulges to.
 * - `seize`: the circle's centre, the arrow's tip, then a point on the circle.
 * - `point`: one point; the symbol is a fixed size on screen.
 * - `ring`: one centre; radii are in `props`.
 * - `sector`: a centre, then the far end of the left and of the right limit.
 */
export type DrawRule =
  | 'line'
  | 'area'
  | 'axis'
  | 'bar'
  | 'hook'
  | 'two'
  | 'fan'
  | 'four'
  | 'flanks'
  | 'turn'
  | 'seize'
  | 'point'
  | 'ring'
  | 'sector';

/** The numbers behind a draw rule. */
export interface DrawRuleSpec {
  /** Clicks the user makes: exactly this many, or at least this many when `open`. */
  clicks: number;
  /** Fewest control points a finished graphic stores. */
  points: number;
  /** True when the user may go on adding points and ends with a double click. */
  open?: boolean;
  /** True when the points make a closed ring. */
  closed?: boolean;
  /** Points at the end of the list that are not part of the line (an axis's width point). */
  trailing?: number;
}

/** Every draw rule's numbers. */
export const DRAW_RULES: Readonly<Record<DrawRule, DrawRuleSpec>> = {
  line: { clicks: 2, points: 2, open: true },
  area: { clicks: 3, points: 3, open: true, closed: true },
  axis: { clicks: 2, points: 3, open: true, trailing: 1 },
  bar: { clicks: 2, points: 3 },
  hook: { clicks: 2, points: 3 },
  two: { clicks: 2, points: 2 },
  fan: { clicks: 2, points: 3 },
  four: { clicks: 2, points: 4 },
  flanks: { clicks: 2, points: 4 },
  turn: { clicks: 2, points: 3 },
  seize: { clicks: 2, points: 3 },
  point: { clicks: 1, points: 1 },
  ring: { clicks: 1, points: 1 },
  sector: { clicks: 3, points: 3 },
};

/** One graphic type in the catalogue. */
export interface TacticalGraphic {
  /** Our stable type id, as stored on boards. */
  type: string;
  /** Name shown to users, British term first. */
  name: string;
  /** What it is and what it means for the plan, in a sentence or two. */
  description: string;
  /** Palette group. */
  group: TacticalGroup;
  /** How its points are placed. */
  rule: DrawRule;
  /** MIL-STD-2525D / APP-6D entity code in symbol set 25, or empty when it has none. */
  d: string;
  /** MIL-STD-2525E entity code. */
  e: string;
  /** False when the 2525E code is assumed to match 2525D rather than checked. */
  eChecked: boolean;
  /** Name of the generator in `SHAPES`. Absent for point symbols, rings and sectors. */
  shape?: string;
  /** Settings for the generator. */
  options?: ShapeOptions;
  /** For `bar` graphics: default depth as a share of the bar's length. */
  depth?: number;
  /** Abbreviation put before the name on the map, for example `NAI`. */
  prefix?: string;
  /** True when a new one starts with no name. */
  unnamed?: boolean;
  /** Names offered in turn. */
  names?: readonly string[];
  /** Default line colour. Black when absent. */
  colour?: string;
  /** Other words people search for: the US term, abbreviations. */
  also?: string;
  /** Point symbols: true when the symbol does not show the name, so it is written beside it. */
  named?: boolean;
  /** What to tell the user while drawing it. A default for the rule when absent. */
  hint?: string;
}

/** Colour obstacles are drawn in. */
export const OBSTACLE_GREEN = '#1f7a3a';
/** Colour hostile graphics are drawn in. */
export const HOSTILE_RED = '#c8372d';

const COLOURS = ['RED', 'BLUE', 'GREEN', 'BROWN', 'GOLD', 'GREY', 'WHITE', 'SILVER'] as const;
const BIRDS = ['HAWK', 'OSPREY', 'MERLIN', 'KITE', 'HARRIER', 'RAVEN', 'FALCON'] as const;
const TREES = ['OAK', 'ELM', 'ASH', 'BEECH', 'ROWAN', 'HAZEL', 'YEW'] as const;
const RIVERS = ['AVON', 'TAMAR', 'SEVERN', 'TRENT', 'TYNE', 'CLYDE', 'TEES'] as const;

type Row = Omit<TacticalGraphic, 'e' | 'eChecked' | 'group'> & { e?: string; eChecked?: boolean };

/** Rows whose 2525E code was checked against a 2525E listing. */
const checked = (group: TacticalGroup, rows: Row[]): TacticalGraphic[] =>
  rows.map((row) => ({ ...row, group, e: row.e ?? row.d, eChecked: row.eChecked ?? true }));
/** Rows whose 2525E code is assumed to be the same as 2525D. */
const assumed = (group: TacticalGroup, rows: Row[]): TacticalGraphic[] =>
  rows.map((row) => ({ ...row, group, e: row.e ?? row.d, eChecked: false }));

const ABOVE = { labels: 'above-ends' } as const;

const LINES: TacticalGraphic[] = [
  ...checked('lines', [
    {
      type: 'phase-line',
      name: 'Phase line',
      description: '',
      rule: 'line',
      d: '140300',
      shape: 'line',
      also: 'PL report line',
    },
    {
      type: 'start-line',
      name: 'Start line',
      description: '',
      rule: 'line',
      d: '141000',
      shape: 'line',
      also: 'SL LD line of departure',
    },
    {
      type: 'boundary',
      name: 'Boundary',
      description: '',
      rule: 'line',
      d: '110100',
      shape: 'line',
      also: 'BDY',
    },
    {
      type: 'flot',
      name: 'Forward line of own troops',
      description:
        'The line of the most forward friendly troops at a given time. Fires beyond it need less clearance; fires short of it risk your own side. Draw it left to right with the enemy above: the bumps point at them.',
      rule: 'line',
      d: '140100',
      shape: 'line',
      options: { deco: 'flot', labels: 'none' },
      unnamed: true,
      also: 'FLOT',
    },
    {
      type: 'feba',
      name: 'Forward edge of the battle area',
      description:
        'The front edge of the ground where the main defensive battle is to be fought. Covering and screening forces work forward of it.',
      rule: 'line',
      d: '140400',
      shape: 'line',
      options: ABOVE,
      prefix: 'FEBA',
      unnamed: true,
    },
    {
      type: 'ld-lc',
      name: 'Start line on the line of contact',
      description:
        'Used when the attack starts from where troops are already in contact with the enemy, so the start line and the line of contact are the same. The US term is line of departure / line of contact (LD/LC).',
      rule: 'line',
      d: '141100',
      shape: 'line',
      options: ABOVE,
      prefix: 'LD/LC',
      unnamed: true,
      also: 'LD/LC line of departure line of contact',
    },
    {
      type: 'limit-of-advance',
      name: 'Limit of exploitation',
      description:
        'The line attacking troops must not go beyond without fresh orders. It stops units running into friendly fire or outrunning their support. The US term is limit of advance (LOA).',
      rule: 'line',
      d: '140900',
      shape: 'line',
      options: ABOVE,
      prefix: 'LOE',
      unnamed: true,
      also: 'LOE LOA limit of advance',
    },
    {
      type: 'final-coordination-line',
      name: 'Final coordination line',
      description:
        'A line close to the enemy position where supporting fire lifts or shifts and the assault goes in. Everyone must know it, because fire and movement change here.',
      rule: 'line',
      d: '140700',
      shape: 'line',
      options: ABOVE,
      prefix: 'FCL',
      unnamed: true,
    },
    {
      type: 'probable-line-of-deployment',
      name: 'Probable line of deployment',
      description:
        'Where a unit expects to shake out into assault formation, usually at night or in poor visibility. Drawn dashed because it is planned, not fixed.',
      rule: 'line',
      d: '141200',
      shape: 'line',
      options: { labels: 'above-ends', dashed: true },
      prefix: 'PLD',
      unnamed: true,
    },
    {
      type: 'release-line',
      name: 'Release line',
      description:
        'Where a commander lets go of sub-units: from here each one moves on its own route under its own control.',
      rule: 'line',
      d: '141600',
      shape: 'line',
      options: ABOVE,
      prefix: 'RL',
      unnamed: true,
    },
    {
      type: 'main-supply-route',
      name: 'Main supply route',
      description:
        'The main road that supplies, casualties and reinforcements move along. Keep it open and do not block it with your own plan.',
      rule: 'line',
      d: '330300',
      shape: 'line',
      options: { labels: 'mid' },
      prefix: 'MSR',
      names: RIVERS,
    },
    {
      type: 'alternate-supply-route',
      name: 'Alternative supply route',
      description: 'The route used when the main supply route is cut or too busy.',
      rule: 'line',
      d: '330400',
      shape: 'line',
      options: { labels: 'mid' },
      prefix: 'ASR',
      names: RIVERS,
      also: 'alternate supply route',
    },
  ]),
];

const AREAS: TacticalGraphic[] = checked('areas', [
  {
    type: 'objective',
    name: 'Objective',
    description: '',
    rule: 'area',
    d: '151700',
    shape: 'area',
    options: { smooth: true },
    also: 'OBJ',
  },
  {
    type: 'area-of-operations',
    name: 'Area of operations',
    description:
      'The ground a commander is given to work in. Inside it the unit is responsible for what happens; outside it, someone else is.',
    rule: 'area',
    d: '120100',
    shape: 'area',
    prefix: 'AO',
    names: COLOURS,
  },
  {
    type: 'named-area-of-interest',
    name: 'Named area of interest',
    description:
      'A place to watch because what the enemy does there shows which course of action they have chosen. Each one needs someone tasked to look at it.',
    rule: 'area',
    d: '120200',
    shape: 'area',
    prefix: 'NAI',
  },
  {
    type: 'target-area-of-interest',
    name: 'Target area of interest',
    description:
      'A place where the enemy can be struck to best effect. It is tied to a named area of interest that triggers it and a weapon that covers it.',
    rule: 'area',
    d: '120300',
    shape: 'area',
    prefix: 'TAI',
  },
  {
    type: 'general-area',
    name: 'Area',
    description: 'Any named piece of ground that does not have a graphic of its own.',
    rule: 'area',
    d: '150100',
    shape: 'area',
    options: { smooth: true },
    names: TREES,
  },
  {
    type: 'assembly-area',
    name: 'Assembly area',
    description:
      'Where a unit gathers out of contact to prepare: orders, rehearsals, resupply and rest before the operation.',
    rule: 'area',
    d: '150200',
    shape: 'area',
    options: { smooth: true },
    prefix: 'AA',
    names: TREES,
  },
  {
    type: 'attack-position',
    name: 'Forming-up place',
    description:
      'The last covered place before the start line, where the assaulting troops shake out into formation. Time spent here is kept short. The US term is attack position (ATK).',
    rule: 'area',
    d: '151600',
    shape: 'area',
    options: { smooth: true },
    prefix: 'FUP',
    names: TREES,
    also: 'FUP ATK attack position forming up point',
  },
  {
    type: 'assault-position',
    name: 'Assault position',
    description:
      'The covered place just short of the objective from which the final assault is launched.',
    rule: 'area',
    d: '151500',
    shape: 'area',
    options: { smooth: true },
    prefix: 'ASLT',
    names: TREES,
  },
  {
    type: 'engagement-area',
    name: 'Engagement area',
    description:
      'Ground chosen in advance where the enemy is to be caught and destroyed by the massed fire of every weapon that can reach it. Often called a killing area (KA).',
    rule: 'area',
    d: '151300',
    shape: 'area',
    prefix: 'EA',
    names: BIRDS,
    also: 'EA KA killing area',
  },
  {
    type: 'drop-zone',
    name: 'Drop zone',
    description: 'Where parachute troops or air-dropped supplies land.',
    rule: 'area',
    d: '150600',
    shape: 'area',
    prefix: 'DZ',
    names: BIRDS,
  },
  {
    type: 'landing-zone',
    name: 'Landing zone',
    description:
      'Where aircraft, usually helicopters, set troops down. British orders often say helicopter landing site (HLS).',
    rule: 'area',
    d: '150800',
    shape: 'area',
    prefix: 'LZ',
    names: BIRDS,
    also: 'LZ HLS helicopter landing site',
  },
  {
    type: 'pickup-zone',
    name: 'Pick-up zone',
    description: 'Where helicopters collect troops for an air move.',
    rule: 'area',
    d: '150900',
    shape: 'area',
    prefix: 'PZ',
    names: BIRDS,
    also: 'PZ pickup zone',
  },
  {
    type: 'battle-position',
    name: 'Battle position',
    description:
      'A defensive position sited to cover a likely enemy approach. The unit in it fights from here and does not leave without orders.',
    rule: 'area',
    d: '151200',
    shape: 'area',
    options: { smooth: true },
    prefix: 'BP',
    also: 'BP',
  },
  {
    type: 'strong-point',
    name: 'Strong point',
    description:
      'A heavily fortified battle position, dug in and wired to hold all round and tie the defence together. Expensive to build, so used where the ground must not be lost.',
    rule: 'area',
    d: '151203',
    shape: 'area',
    options: { smooth: true, deco: 'ticks' },
    prefix: 'SP',
    also: 'SP strongpoint',
  },
  {
    type: 'fortified-area',
    name: 'Fortified area',
    description:
      'Ground prepared with field defences in depth: trenches, bunkers and obstacles covering each other.',
    rule: 'area',
    d: '151000',
    shape: 'area',
    options: { deco: 'battlement' },
    unnamed: true,
  },
  {
    type: 'encirclement',
    name: 'Encirclement',
    description:
      'A force surrounded and cut off from its supplies and reinforcements. Draw the line round the force that is trapped.',
    rule: 'area',
    d: '151800',
    shape: 'area',
    options: { smooth: true, deco: 'teeth' },
    unnamed: true,
  },
]);

const MANOEUVRE: TacticalGraphic[] = checked('manoeuvre', [
  {
    type: 'axis',
    name: 'Axis of advance',
    description: '',
    rule: 'line',
    d: '151404',
    shape: 'axis-fixed',
    also: 'axis simple',
    hint: 'Click from the start of the axis to its tip. Double-click or Enter to finish.',
  },
  {
    type: 'axis-main',
    name: 'Axis of advance, main attack',
    description:
      'The direction of the attack that carries the weight of the plan. The double head marks it as the main effort; everything else supports it.',
    rule: 'axis',
    d: '151403',
    shape: 'axis',
    options: { head: 'double' },
    names: ['KESTREL', 'SWIFT', 'HERON', 'PLOVER', 'CURLEW'],
    also: 'main attack main effort',
  },
  {
    type: 'axis-supporting',
    name: 'Axis of advance, supporting attack',
    description:
      'The direction of an attack that helps the main one: fixing the enemy, drawing off reserves or protecting a flank.',
    rule: 'axis',
    d: '151404',
    shape: 'axis',
    names: ['KESTREL', 'SWIFT', 'HERON', 'PLOVER', 'CURLEW'],
    also: 'supporting attack',
  },
  {
    type: 'axis-airborne',
    name: 'Axis of advance, airborne',
    description:
      'The direction airborne or air-assault troops are flown in along. The twist in the shaft marks it as an air move.',
    rule: 'axis',
    d: '151401',
    shape: 'axis',
    options: { variant: 'airborne' },
    names: ['KESTREL', 'SWIFT', 'HERON', 'PLOVER', 'CURLEW'],
    also: 'air assault aviation',
  },
  {
    type: 'direction-of-attack-main',
    name: 'Direction of attack, main',
    description:
      'The exact route the main attack must follow. Tighter than an axis of advance: the unit may not stray from it.',
    rule: 'line',
    d: '140602',
    shape: 'arrow',
    options: { head: 'double' },
    unnamed: true,
  },
  {
    type: 'direction-of-attack-supporting',
    name: 'Direction of attack, supporting',
    description: 'The exact route a supporting attack must follow.',
    rule: 'line',
    d: '140603',
    shape: 'arrow',
    options: { head: 'single' },
    unnamed: true,
  },
  {
    type: 'direction-of-attack-aviation',
    name: 'Direction of attack, aviation',
    description: 'The route attack helicopters or other aircraft fly in to strike.',
    rule: 'line',
    d: '140601',
    shape: 'arrow',
    options: { head: 'aviation' },
    unnamed: true,
  },
  {
    type: 'attack-by-fire',
    name: 'Attack by fire position',
    description:
      'A position from which a unit destroys the enemy with direct fire without closing with them. The arrow points at the target.',
    rule: 'bar',
    d: '152000',
    shape: 'attack-by-fire',
    depth: 0.9,
    unnamed: true,
    also: 'ABF',
    hint: 'Click each end of the firing line. Drag the third dot to aim the arrow.',
  },
  {
    type: 'support-by-fire',
    name: 'Support by fire position',
    description:
      'A position from which a unit fires to help another unit move: the fire support group in an attack. The arrows mark the left and right of its arc.',
    rule: 'four',
    d: '152100',
    shape: 'support-by-fire',
    unnamed: true,
    also: 'SBF fire support group fire base',
    hint: 'Click each end of the firing line. Drag the arrow tips to set the arc.',
  },
  {
    type: 'ambush',
    name: 'Ambush',
    description:
      'A surprise attack from a hidden position on a moving or briefly halted enemy. The arrow points into the killing area.',
    rule: 'bar',
    d: '141700',
    shape: 'ambush',
    depth: 0.9,
    unnamed: true,
    hint: 'Click each end of the ambush position. Drag the third dot to aim it.',
  },
  {
    type: 'infiltration-lane',
    name: 'Infiltration lane',
    description:
      'A corridor through the enemy’s positions that small groups slip along unseen. Fires into it are held back while they do.',
    rule: 'bar',
    d: '140800',
    shape: 'lanes',
    depth: 0.14,
    names: COLOURS,
    hint: 'Click each end of the lane. Drag the third dot to set its width.',
  },
  {
    type: 'principal-direction-of-fire',
    name: 'Arc of fire',
    description:
      'The left and right limits a weapon is responsible for. The US term is principal direction of fire (PDF) for the line it is laid on.',
    rule: 'fan',
    d: '140500',
    e: '140503',
    shape: 'fan',
    unnamed: true,
    also: 'PDF principal direction of fire arcs',
    hint: 'Click the weapon, then the end of one limit. Drag the dots to set both.',
  },
  {
    type: 'search-area',
    name: 'Search area',
    description: 'The ground a reconnaissance or surveillance asset is tasked to search.',
    rule: 'fan',
    d: '152200',
    shape: 'fan',
    options: { variant: 'search' },
    unnamed: true,
    also: 'reconnaissance recce',
    hint: 'Click where the search starts, then the end of one limit. Drag the dots to set both.',
  },
]);

const FIRE_AREA = { labels: 'above-ends' } as const;

const FIRES: TacticalGraphic[] = [
  ...assumed('fires', [
    {
      type: 'fire-support-coordination-line',
      name: 'Fire support coordination line',
      description:
        'Beyond this line, targets can be attacked without clearing each one with the ground commander. Short of it, every strike must be coordinated.',
      rule: 'line',
      d: '260100',
      shape: 'line',
      options: FIRE_AREA,
      prefix: 'FSCL',
      unnamed: true,
      also: 'FSCL',
    },
    {
      type: 'coordinated-fire-line',
      name: 'Coordinated fire line',
      description:
        'Beyond this line, artillery and mortars may fire without asking the unit that owns the ground. It speeds up fire where no friendly troops are.',
      rule: 'line',
      d: '260200',
      shape: 'line',
      options: { labels: 'mid' },
      prefix: 'CFL',
      unnamed: true,
      also: 'CFL',
    },
    {
      type: 'no-fire-line',
      name: 'No-fire line',
      description:
        'Short of this line, nobody fires without the say-so of the unit in front. It protects forward troops from their own guns.',
      rule: 'line',
      d: '260300',
      shape: 'line',
      options: FIRE_AREA,
      prefix: 'NFL',
      unnamed: true,
      also: 'NFL',
    },
    {
      type: 'restrictive-fire-line',
      name: 'Restrictive fire line',
      description:
        'A line between two friendly forces closing on each other. Neither fires across it without asking the other.',
      rule: 'line',
      d: '260500',
      shape: 'line',
      options: { labels: 'mid' },
      prefix: 'RFL',
      unnamed: true,
      also: 'RFL',
    },
    {
      type: 'airspace-coordination-area',
      name: 'Airspace coordination area',
      description:
        'A block of airspace kept clear of friendly shells so aircraft can fly through it safely while the guns keep firing elsewhere.',
      rule: 'area',
      d: '240101',
      shape: 'area',
      prefix: 'ACA\n',
      unnamed: true,
      also: 'ACA',
    },
    {
      type: 'free-fire-area',
      name: 'Free-fire area',
      description:
        'An area any weapon may fire into without further clearance. Used where there are known to be no friendly troops or civilians.',
      rule: 'area',
      d: '240201',
      shape: 'area',
      prefix: 'FFA\n',
      unnamed: true,
      also: 'FFA',
    },
    {
      type: 'restrictive-fire-area',
      name: 'Restrictive fire area',
      description:
        'An area where fire is limited: only certain weapons or amounts, unless the headquarters that set it agrees.',
      rule: 'area',
      d: '240401',
      shape: 'area',
      prefix: 'RFA\n',
      unnamed: true,
      also: 'RFA',
    },
    {
      type: 'area-target',
      name: 'Area target',
      description:
        'A target that covers ground rather than a single point, such as a wood edge or a company position. Named with its target number.',
      rule: 'area',
      d: '240801',
      shape: 'area',
      names: ['ZT1001', 'ZT1002', 'ZT1003', 'ZT1004', 'ZT1005', 'ZT1006'],
      also: 'target',
    },
    {
      type: 'linear-target',
      name: 'Linear target',
      description:
        'A target that is a line on the ground, such as a hedgerow or a track. The guns spread their fire along it.',
      rule: 'two',
      d: '240701',
      shape: 'target-line',
      names: ['ZT2001', 'ZT2002', 'ZT2003', 'ZT2004', 'ZT2005', 'ZT2006'],
      also: 'target',
      hint: 'Click each end of the target.',
    },
    {
      type: 'final-protective-fire',
      name: 'Final protective fire',
      description:
        'A pre-arranged wall of fire laid just in front of a defended position to stop an assault. It has first call on the guns and is fired on a single order.',
      rule: 'two',
      d: '240703',
      shape: 'target-line',
      options: { variant: 'fpf' },
      unnamed: true,
      also: 'FPF',
      hint: 'Click each end of the line of fire.',
    },
    {
      type: 'circular-target',
      name: 'Circular target',
      description: 'A target given as a centre and a radius. Named with its target number.',
      rule: 'two',
      d: '240803',
      shape: 'round',
      names: ['ZT3001', 'ZT3002', 'ZT3003', 'ZT3004', 'ZT3005', 'ZT3006'],
      also: 'target',
      hint: 'Click the centre, then the edge.',
    },
    {
      type: 'range-ring',
      name: 'Range ring',
      description:
        'A circle at a set distance from a point, true to scale on the ground. Use it to see what a weapon, a radio or a sensor can reach.',
      rule: 'ring',
      d: '',
      unnamed: true,
      also: 'range circle weapon reach',
      hint: 'Click the centre. Drag the dot on a ring to resize it.',
    },
    {
      type: 'range-sector',
      name: 'Arc and range',
      description:
        'A weapon’s arc drawn true to scale: left and right limits with the nearest and furthest range. Use it for arcs of fire and sector sketches.',
      rule: 'sector',
      d: '',
      unnamed: true,
      also: 'sector arc of fire range card',
      hint: 'Click the weapon, then the end of the left limit, then the right.',
    },
  ]),
  ...checked('fires', [
    {
      type: 'no-fire-area',
      name: 'No-fire area',
      description:
        'An area nobody may fire into, to protect civilians, friendly troops or a site such as a hospital. Only the headquarters that set it can lift it.',
      rule: 'area',
      d: '240301',
      shape: 'area',
      options: { fill: 'hatch' },
      prefix: 'NFA\n',
      unnamed: true,
      also: 'NFA',
    },
  ]),
];

const GREEN = { colour: OBSTACLE_GREEN } as const;

const OBSTACLES: TacticalGraphic[] = [
  ...checked('obstacles', [
    {
      type: 'obstacle-zone',
      name: 'Obstacle zone',
      description:
        'An area in which a formation lets its units lay obstacles. Outside it they may not, so routes for friendly movement stay clear.',
      rule: 'area',
      d: '270200',
      shape: 'area',
      options: { deco: 'zone' },
      ...GREEN,
    },
    {
      type: 'obstacle-belt',
      name: 'Obstacle belt',
      description:
        'A band of obstacles inside an obstacle zone, sited to do one thing to the enemy: block, turn, fix or disrupt.',
      rule: 'area',
      d: '270100',
      shape: 'area',
      options: { deco: 'zone' },
      ...GREEN,
    },
    {
      type: 'obstacle-free-zone',
      name: 'Obstacle-free zone',
      description:
        'An area where no obstacles may be laid, kept open for friendly movement such as a counter-attack route.',
      rule: 'area',
      d: '270300',
      shape: 'area',
      options: { deco: 'zone' },
      prefix: 'FREE\n',
      unnamed: true,
      ...GREEN,
    },
    {
      type: 'obstacle-restricted-zone',
      name: 'Obstacle-restricted zone',
      description:
        'An area where obstacles are limited by type or number, set by a higher headquarters to protect its future plans.',
      rule: 'area',
      d: '270400',
      shape: 'area',
      options: { deco: 'zone', fill: 'hatch' },
      unnamed: true,
      ...GREEN,
    },
    {
      type: 'mined-area',
      name: 'Mined area',
      description:
        'Ground known or believed to hold mines, without the pattern of a laid minefield. Treat all of it as dangerous.',
      rule: 'area',
      d: '270800',
      shape: 'area',
      options: { mines: 'both' },
      unnamed: true,
      ...GREEN,
    },
    {
      type: 'minefield-area',
      name: 'Minefield, drawn to shape',
      description:
        'A laid minefield drawn with its real edges. Nothing crosses it except through a marked lane.',
      rule: 'area',
      d: '270707',
      shape: 'area',
      options: { mines: 'grid' },
      unnamed: true,
      ...GREEN,
      also: 'minefield dynamic',
    },
    {
      type: 'anti-tank-ditch',
      name: 'Anti-tank ditch',
      description:
        'A ditch dug to stop vehicles. It only works when covered by fire: an unwatched ditch is soon bridged. Draw it left to right with the enemy above: the teeth point at them.',
      rule: 'line',
      d: '290202',
      shape: 'line',
      options: { deco: 'ditch', labels: 'none' },
      unnamed: true,
      ...GREEN,
      also: 'AT ditch antitank',
    },
    {
      type: 'anti-tank-ditch-under-construction',
      name: 'Anti-tank ditch, being dug',
      description:
        'An anti-tank ditch that is not finished. The hollow teeth show it cannot yet be relied on.',
      rule: 'line',
      d: '290201',
      shape: 'line',
      options: { deco: 'ditch-open', labels: 'none' },
      unnamed: true,
      ...GREEN,
      also: 'AT ditch antitank under construction',
    },
    {
      type: 'wire',
      name: 'Wire obstacle',
      description:
        'Barbed wire of no particular type. It slows troops on foot and holds them where your weapons can reach them.',
      rule: 'line',
      d: '290301',
      shape: 'line',
      options: { deco: 'wire', labels: 'none' },
      unnamed: true,
      ...GREEN,
      also: 'barbed wire fence',
    },
    {
      type: 'single-concertina',
      name: 'Single concertina',
      description: 'One coil of concertina wire. Quick to lay, and slows troops on foot.',
      rule: 'line',
      d: '290307',
      shape: 'line',
      options: { deco: 'concertina', labels: 'none' },
      unnamed: true,
      ...GREEN,
      also: 'wire coil',
    },
    {
      type: 'triple-concertina',
      name: 'Triple concertina',
      description:
        'Three coils of concertina wire, two on the ground and one on top. A serious obstacle to troops on foot.',
      rule: 'line',
      d: '290309',
      shape: 'line',
      options: { deco: 'concertina3', labels: 'none' },
      unnamed: true,
      ...GREEN,
      also: 'wire coil triple strand',
    },
    {
      type: 'lane',
      name: 'Lane',
      description:
        'A cleared and marked way through an obstacle or minefield. Everyone must know where it is, and it is closed behind the last friendly troops.',
      rule: 'two',
      d: '290600',
      shape: 'lane',
      unnamed: true,
      ...GREEN,
      also: 'gap breach lane',
      hint: 'Click where the lane enters the obstacle, then where it leaves.',
    },
    {
      type: 'gap',
      name: 'Bridge or gap',
      description:
        'A bridge, or a gap left in an obstacle belt, where movement is squeezed into a narrow crossing.',
      rule: 'bar',
      d: '271100',
      shape: 'crossing',
      depth: 0.22,
      unnamed: true,
      ...GREEN,
      also: 'bridge crossing',
      hint: 'Click each end of one side. Drag the third dot to set the width.',
    },
    {
      type: 'ford',
      name: 'Ford',
      description: 'A place where a river is shallow enough to wade or drive across.',
      rule: 'bar',
      d: '271500',
      shape: 'crossing',
      options: { variant: 'ford' },
      depth: 0.22,
      unnamed: true,
      ...GREEN,
      also: 'river crossing easy',
      hint: 'Click each end of one bank. Drag the third dot to set the width.',
    },
    {
      type: 'roadblock',
      name: 'Roadblock',
      description:
        'A road closed by a finished obstacle, such as a crater, a felled tree or a barrier.',
      rule: 'two',
      d: '271204',
      shape: 'roadblock',
      options: { variant: 'complete' },
      unnamed: true,
      ...GREEN,
      also: 'crater demolition complete',
      hint: 'Click either side of the road.',
    },
    {
      type: 'roadblock-planned',
      name: 'Roadblock, planned',
      description:
        'A roadblock that is planned or prepared but not yet closed. The road is still open.',
      rule: 'two',
      d: '271201',
      shape: 'roadblock',
      options: { dashed: true },
      unnamed: true,
      ...GREEN,
      also: 'reserved demolition',
      hint: 'Click either side of the road.',
    },
    {
      type: 'obstacle-effect-block',
      name: 'Obstacle effect: block',
      description:
        'Obstacles laid to stop the enemy dead on this approach. Needs the most material and must be covered by fire.',
      rule: 'bar',
      d: '270501',
      shape: 'block',
      depth: 0.7,
      unnamed: true,
      ...GREEN,
      hint: 'Click each end of the bar. Drag the third dot to set the stem.',
    },
    {
      type: 'obstacle-effect-disrupt',
      name: 'Obstacle effect: disrupt',
      description:
        'Obstacles laid to break up the enemy’s formation and timing, so they arrive piecemeal.',
      rule: 'bar',
      d: '270502',
      shape: 'disrupt',
      options: { variant: 'effect' },
      depth: 0.9,
      unnamed: true,
      ...GREEN,
      hint: 'Click each end of the spine. Drag the third dot to set the arrows.',
    },
    {
      type: 'obstacle-effect-fix',
      name: 'Obstacle effect: fix',
      description:
        'Obstacles laid to slow the enemy inside an area so they can be destroyed there.',
      rule: 'two',
      d: '270503',
      shape: 'fix',
      unnamed: true,
      ...GREEN,
      hint: 'Click the tail, then the tip.',
    },
    {
      type: 'obstacle-effect-turn',
      name: 'Obstacle effect: turn',
      description:
        'Obstacles laid to push the enemy off the route they want and on to one that suits you.',
      rule: 'turn',
      d: '270504',
      shape: 'turn',
      unnamed: true,
      ...GREEN,
      hint: 'Click the tail, then the tip. Drag the third dot to flip the curve.',
    },
    {
      type: 'bypass-easy',
      name: 'Obstacle bypass: easy',
      description: 'The obstacle can be passed round without difficulty.',
      rule: 'bar',
      d: '270601',
      shape: 'bracket',
      options: { head: 'plain' },
      depth: 0.9,
      unnamed: true,
      ...GREEN,
      hint: 'Click the two arrow tips. Drag the third dot to set the depth.',
    },
    {
      type: 'bypass-difficult',
      name: 'Obstacle bypass: difficult',
      description: 'The obstacle can be passed round, but slowly or with effort.',
      rule: 'bar',
      d: '270602',
      shape: 'bracket',
      options: { head: 'plain', variant: 'zigzag' },
      depth: 0.9,
      unnamed: true,
      ...GREEN,
      hint: 'Click the two arrow tips. Drag the third dot to set the depth.',
    },
    {
      type: 'bypass-impossible',
      name: 'Obstacle bypass: impossible',
      description: 'There is no way round the obstacle. It must be breached or avoided altogether.',
      rule: 'bar',
      d: '270603',
      shape: 'bracket',
      options: { head: 'plain', variant: 'barrier' },
      depth: 0.9,
      unnamed: true,
      ...GREEN,
      hint: 'Click the two arrow tips. Drag the third dot to set the depth.',
    },
  ]),
  ...assumed('obstacles', [
    {
      type: 'obstacle-line',
      name: 'Obstacle line',
      description:
        'A line of obstacles of any kind. Draw it left to right with the enemy above: the teeth point at them.',
      rule: 'line',
      d: '290100',
      shape: 'line',
      options: { deco: 'teeth', labels: 'none' },
      unnamed: true,
      ...GREEN,
    },
  ]),
];

const TWO_ARROW = 'Click the two ends. Drag the third dot to set the depth.';

const TASKS: TacticalGraphic[] = checked('tasks', [
  {
    type: 'task-block',
    name: 'Block',
    description:
      'Stop the enemy passing this point or using this route. The bar is across their path; they do not get through.',
    rule: 'bar',
    d: '340100',
    shape: 'block',
    options: { letter: 'B' },
    depth: 0.7,
    unnamed: true,
    hint: 'Click each end of the bar. Drag the third dot to set the stem.',
  },
  {
    type: 'task-breach',
    name: 'Breach',
    description:
      'Break through or make a gap in an obstacle or a defended line so others can pass.',
    rule: 'bar',
    d: '340200',
    shape: 'bracket',
    options: { letter: 'B' },
    depth: 0.8,
    unnamed: true,
    hint: TWO_ARROW,
  },
  {
    type: 'task-bypass',
    name: 'Bypass',
    description:
      'Go round an obstacle or an enemy position to keep up momentum, leaving it for others.',
    rule: 'bar',
    d: '340300',
    shape: 'bracket',
    options: { letter: 'B', head: 'single' },
    depth: 0.8,
    unnamed: true,
    hint: TWO_ARROW,
  },
  {
    type: 'task-canalise',
    name: 'Canalise',
    description:
      'Squeeze the enemy into a narrow strip of ground, using obstacles, fire or the ground itself. The US spelling is canalize.',
    rule: 'bar',
    d: '340400',
    shape: 'bracket',
    options: { letter: 'C', deco: 'in' },
    depth: 0.8,
    unnamed: true,
    also: 'canalize',
    hint: TWO_ARROW,
  },
  {
    type: 'task-clear',
    name: 'Clear',
    description:
      'Remove all enemy from the area up to the line. Nothing organised is left behind to fight.',
    rule: 'bar',
    d: '340500',
    shape: 'clear',
    options: { letter: 'C' },
    depth: 0.7,
    unnamed: true,
    hint: 'Click each end of the line to clear up to. Drag the third dot to set the arrows.',
  },
  {
    type: 'task-counter-attack',
    name: 'Counter-attack',
    description:
      'An attack by a defending force against an enemy who has attacked, to win back ground or destroy them while they are off balance. Dashed because it waits to be triggered.',
    rule: 'axis',
    d: '340600',
    shape: 'axis',
    options: { dashed: true },
    prefix: 'CATK',
    unnamed: true,
    also: 'CATK counterattack',
  },
  {
    type: 'task-delay',
    name: 'Delay',
    description:
      'Trade ground for time: slow the enemy and hurt them without getting drawn into a decisive fight.',
    rule: 'hook',
    d: '340800',
    shape: 'hook',
    options: { letter: 'D' },
    unnamed: true,
  },
  {
    type: 'task-disrupt',
    name: 'Disrupt',
    description:
      'Break up the enemy’s formation and timing so they attack piecemeal or late and cannot do what they planned.',
    rule: 'bar',
    d: '341000',
    shape: 'disrupt',
    options: { letter: 'D' },
    depth: 0.9,
    unnamed: true,
    hint: 'Click each end of the spine. Drag the third dot to set the arrows.',
  },
  {
    type: 'task-fix',
    name: 'Fix',
    description:
      'Hold the enemy where they are so they cannot move to interfere elsewhere. They need not be destroyed, only pinned.',
    rule: 'two',
    d: '341100',
    shape: 'fix',
    options: { letter: 'F' },
    unnamed: true,
    hint: 'Click the tail, then the tip at the enemy.',
  },
  {
    type: 'task-follow-and-assume',
    name: 'Follow and assume',
    description:
      'Follow the leading unit ready to take over its task if it is stopped or worn down.',
    rule: 'two',
    d: '341200',
    shape: 'follow',
    unnamed: true,
    hint: 'Click the tail, then the tip.',
  },
  {
    type: 'task-follow-and-support',
    name: 'Follow and support',
    description:
      'Follow the leading unit and do the jobs that would slow it down: clear bypassed enemy, hold ground, guard routes.',
    rule: 'two',
    d: '341300',
    shape: 'follow',
    options: { variant: 'support' },
    unnamed: true,
    hint: 'Click the tail, then the tip.',
  },
  {
    type: 'task-isolate',
    name: 'Isolate',
    description:
      'Cut the enemy off from help: seal them in so they cannot be reinforced, resupplied or withdrawn.',
    rule: 'two',
    d: '341500',
    shape: 'circuit',
    options: { variant: 'isolate', letter: 'I' },
    unnamed: true,
    hint: 'Click the centre, then the edge.',
  },
  {
    type: 'task-occupy',
    name: 'Occupy',
    description: 'Move on to a piece of ground and take control of it, without a fight expected.',
    rule: 'two',
    d: '341700',
    shape: 'circuit',
    options: { variant: 'occupy', letter: 'O' },
    unnamed: true,
    hint: 'Click the centre, then the edge.',
  },
  {
    type: 'task-penetrate',
    name: 'Penetrate',
    description: 'Break through the enemy’s defence on a narrow front and get into their rear.',
    rule: 'bar',
    d: '341800',
    shape: 'penetrate',
    options: { letter: 'P' },
    depth: 0.9,
    unnamed: true,
    hint: 'Click each end of the line to break through. Drag the third dot to set the arrow.',
  },
  {
    type: 'task-relief-in-place',
    name: 'Relief in place',
    description:
      'One unit takes over another’s position and task while the outgoing unit withdraws through it.',
    rule: 'hook',
    d: '341900',
    shape: 'hook',
    options: { letter: 'RIP', variant: 'relief' },
    unnamed: true,
    also: 'RIP',
  },
  {
    type: 'task-retire',
    name: 'Retire',
    description: 'Move away from the enemy when not in contact with them.',
    rule: 'hook',
    d: '342000',
    shape: 'hook',
    options: { letter: 'R' },
    unnamed: true,
  },
  {
    type: 'task-secure',
    name: 'Secure',
    description:
      'Take control of a place and stop the enemy damaging or retaking it. It need not be physically occupied.',
    rule: 'two',
    d: '342100',
    shape: 'circuit',
    options: { letter: 'S' },
    unnamed: true,
    hint: 'Click the centre, then the edge.',
  },
  {
    type: 'task-screen',
    name: 'Screen',
    description:
      'Watch a flank or a front and give early warning. A screen reports and harasses; it does not stand and fight.',
    rule: 'flanks',
    d: '342203',
    shape: 'security',
    options: { letter: 'S' },
    unnamed: true,
    hint: 'Click the two outer ends. Drag the inner dots to fit round the unit.',
  },
  {
    type: 'task-guard',
    name: 'Guard',
    description:
      'Protect the main force by fighting for time as well as watching. Stronger than a screen and stays within range of the main force’s guns.',
    rule: 'flanks',
    d: '342202',
    shape: 'security',
    options: { letter: 'G' },
    unnamed: true,
    hint: 'Click the two outer ends. Drag the inner dots to fit round the unit.',
  },
  {
    type: 'task-cover',
    name: 'Cover',
    description:
      'Protect the main force by fighting on its own, well forward, with its own support. The strongest of the three security tasks.',
    rule: 'flanks',
    d: '342201',
    shape: 'security',
    options: { letter: 'C' },
    unnamed: true,
    hint: 'Click the two outer ends. Drag the inner dots to fit round the unit.',
  },
  {
    type: 'task-seize',
    name: 'Seize',
    description:
      'Take a place by force and hold it. The circle is on the unit; the arrow ends on the ground.',
    rule: 'seize',
    d: '342300',
    shape: 'seize',
    options: { letter: 'S' },
    unnamed: true,
    hint: 'Click the unit, then the ground to seize.',
  },
  {
    type: 'task-withdraw',
    name: 'Withdraw',
    description: 'Break contact with the enemy and move away, in good order and under control.',
    rule: 'hook',
    d: '342400',
    shape: 'hook',
    options: { letter: 'W' },
    unnamed: true,
  },
  {
    type: 'task-destroy',
    name: 'Destroy',
    description:
      'Damage the enemy so badly they cannot fight until rebuilt. The most demanding effect to ask for.',
    rule: 'point',
    d: '340900',
    unnamed: true,
  },
  {
    type: 'task-neutralise',
    name: 'Neutralise',
    description:
      'Put the enemy out of action for a time, so they cannot interfere with this operation. The US spelling is neutralize.',
    rule: 'point',
    d: '341600',
    unnamed: true,
    also: 'neutralize',
  },
  {
    type: 'task-suppress',
    name: 'Suppress',
    description:
      'Keep the enemy’s heads down with fire so they cannot shoot back or move while yours do.',
    rule: 'point',
    d: '342800',
    unnamed: true,
  },
  {
    type: 'task-interdict',
    name: 'Interdict',
    description:
      'Stop, slow or break up the enemy’s use of a route or an area before they can use it.',
    rule: 'point',
    d: '341400',
    unnamed: true,
  },
]);

const POINTS: TacticalGraphic[] = [
  ...assumed('points', [
    {
      type: 'checkpoint',
      name: 'Checkpoint',
      description:
        'A known spot on the ground used to control movement and report position: “passing checkpoint 3”.',
      rule: 'point',
      d: '130300',
      also: 'CKP CP',
    },
    {
      type: 'start-point',
      name: 'Start point',
      description: 'Where a column joins its route and the move is timed from.',
      rule: 'point',
      d: '131600',
      also: 'SP',
    },
    {
      type: 'release-point',
      name: 'Release point',
      description: 'Where units leave the route and come back under their own commanders.',
      rule: 'point',
      d: '131500',
      also: 'RP',
    },
    {
      type: 'rally-point',
      name: 'Rendezvous',
      description:
        'Where a patrol or unit regroups if it is split up or after an action. The US term is rally point.',
      rule: 'point',
      d: '131400',
      also: 'RV RLY rally point ERV',
    },
    {
      type: 'link-up-point',
      name: 'Link-up point',
      description: 'Where two friendly forces plan to meet. Recognition signals matter here.',
      rule: 'point',
      d: '131100',
      also: 'LU linkup',
    },
    {
      type: 'passage-point',
      name: 'Passage point',
      description: 'Where one unit passes through another’s position.',
      rule: 'point',
      d: '131200',
      also: 'PP',
    },
    {
      type: 'contact-point',
      name: 'Contact point',
      description:
        'Where two units are to make physical contact, usually on a boundary between them.',
      rule: 'point',
      d: '130500',
    },
    {
      type: 'coordinating-point',
      name: 'Coordinating point',
      description:
        'A point on a boundary where neighbouring units tie in their fire and their positions.',
      rule: 'point',
      d: '130600',
      named: true,
      also: 'coordination point',
    },
    {
      type: 'decision-point',
      name: 'Decision point',
      description:
        'A place or moment at which the commander must choose between options. Miss it and the choice is made for you.',
      rule: 'point',
      d: '130700',
      also: 'DP',
    },
    {
      type: 'observation-post',
      name: 'Observation post',
      description: 'A position from which troops watch and report.',
      rule: 'point',
      d: '160100',
      unnamed: true,
      named: true,
      also: 'OP',
    },
    {
      type: 'target-reference-point',
      name: 'Target reference point',
      description:
        'An easily seen feature used to point out targets and control direct fire: “from TRP 2, left 200”.',
      rule: 'point',
      d: '160300',
      also: 'TRP',
    },
    {
      type: 'point-target',
      name: 'Point target',
      description:
        'A target small enough to be given as one grid reference. Named with its target number.',
      rule: 'point',
      d: '240601',
      named: true,
      names: ['ZT0001', 'ZT0002', 'ZT0003', 'ZT0004', 'ZT0005', 'ZT0006'],
      also: 'target',
    },
  ]),
];

/** Every graphic type in the catalogue, in palette order. */
export const TACTICAL_GRAPHICS: readonly TacticalGraphic[] = [
  ...LINES,
  ...AREAS,
  ...MANOEUVRE,
  ...FIRES,
  ...OBSTACLES,
  ...TASKS,
  ...POINTS,
].map((row) => {
  // The five original types keep the wording they have always had.
  const builtIn = BUILT_IN_GRAPHIC_TYPES.find((def) => def.type === row.type);
  return builtIn ? { ...row, description: builtIn.description } : row;
});

const byType = new Map(TACTICAL_GRAPHICS.map((row) => [row.type, row]));

/** The catalogue entry for a type, or undefined when it is not a catalogued graphic. */
export function tacticalGraphic(type: string): TacticalGraphic | undefined {
  return byType.get(type);
}

/** The label a catalogued graphic shows for a name: `NAI 3`, `FEBA`, `NFA` over a name. */
export function tacticalLabel(row: TacticalGraphic, name: string): string {
  if (!row.prefix) return name;
  if (row.prefix.endsWith('\n')) return name ? row.prefix + name : row.prefix.trim();
  return name ? `${row.prefix} ${name}` : row.prefix;
}

/** The core registry entry for a catalogued graphic. */
export function tacticalTypeDef(row: TacticalGraphic): GraphicTypeDef {
  const spec = DRAW_RULES[row.rule];
  return {
    type: row.type,
    name: row.name,
    description: row.description,
    geometry: spec.closed ? 'area' : 'line',
    minPoints: spec.points,
    label: (name) => tacticalLabel(row, name),
    ...(row.options?.smooth ? { smooth: true } : {}),
    ...(row.names ? { names: row.names } : {}),
    ...(row.colour ? { style: { colour: row.colour } } : {}),
  };
}

// Core learns every catalogued type when this module loads. The five original types are already
// registered with their own labels and are left as they are.
for (const row of TACTICAL_GRAPHICS) {
  if (!BUILT_IN_GRAPHIC_TYPES.some((def) => def.type === row.type)) {
    registerGraphicType(tacticalTypeDef(row));
  }
}

/** Identity of a graphic for its symbol code. */
export type GraphicSide = 'friendly' | 'hostile';

/** Whose a graphic is, read from its `props.side`. Friendly unless it says hostile. */
export function graphicSide(props: Record<string, unknown> | undefined): GraphicSide {
  return props?.['side'] === 'hostile' ? 'hostile' : 'friendly';
}

/** True when a graphic's `props.status` marks it as planned (drawn dashed). */
export function graphicPlanned(props: Record<string, unknown> | undefined): boolean {
  return props?.['status'] === 'planned';
}

/**
 * The 20-digit APP-6D / MIL-STD-2525D symbol code for a catalogued graphic, or null when the type
 * has no standard code. Symbol set 25 (control measures).
 */
export function graphicSidc(type: string, props?: Record<string, unknown>): string | null {
  const entity = byType.get(type)?.d;
  if (!entity) return null;
  const identity = graphicSide(props) === 'hostile' ? '6' : '3';
  const status = graphicPlanned(props) ? '1' : '0';
  return `100${identity}25${status}000${entity}0000`;
}
