// The graphic type registry. A graphic item's `type` is a key into this registry, which says what
// the type is called, how its points are read and how it is labelled. The registry is open:
// feature modules add their own types with registerGraphicType, and a board may hold types that
// are not registered at all (written by a newer version), which are kept and drawn as plain lines.

import type { GraphicItem, GraphicStyle } from './types.js';

/** How a graphic's points are read: an open line or a closed area. */
export type GraphicGeometry = 'line' | 'area';

/** One entry in the graphic type registry. */
export interface GraphicTypeDef {
  /** The key stored in `GraphicItem.type`, for example `phase-line`. Lower case with hyphens. */
  type: string;
  /** Name shown to users, for example `Phase line`. */
  name: string;
  /** What it is for, in a sentence or two of plain English. */
  description: string;
  /** How the points are read. */
  geometry: GraphicGeometry;
  /** Fewest points that make one. */
  minPoints: number;
  /** True when the renderer should curve smoothly through the points. */
  smooth?: boolean;
  /** The label drawn on the map for a graphic with the given name, for example `PL RED`. */
  label(name: string): string;
  /** Names offered in turn when a new one is drawn. */
  names?: readonly string[];
  /** Default drawing style. A graphic's own `style` overrides it field by field. */
  style?: GraphicStyle;
}

const registry = new Map<string, GraphicTypeDef>();

/** Adds a graphic type, or replaces the one registered under the same key. */
export function registerGraphicType(def: GraphicTypeDef): void {
  registry.set(def.type, def);
}

/** Looks up a graphic type. Undefined for types this build does not know. */
export function graphicType(type: string): GraphicTypeDef | undefined {
  return registry.get(type);
}

/** Every registered graphic type, in the order they were registered. */
export function graphicTypes(): GraphicTypeDef[] {
  return [...registry.values()];
}

/** The label to draw for a graphic: `PL RED`, `OBJ FALCON`, or just its name for unknown types. */
export function graphicLabel(graphic: Pick<GraphicItem, 'type' | 'name'>): string {
  const def = registry.get(graphic.type);
  return def ? def.label(graphic.name) : graphic.name;
}

const LINE_NAMES = ['RED', 'BLUE', 'GREEN', 'BROWN', 'GOLD', 'GREY', 'WHITE', 'SILVER'] as const;

/** The five control measures the prototype draws. They are registered when this module loads. */
export const BUILT_IN_GRAPHIC_TYPES: readonly GraphicTypeDef[] = [
  {
    type: 'phase-line',
    name: 'Phase line',
    description:
      'A line across the ground used to control the attack. Units report when they reach or cross it, so everyone knows how far the plan has got.',
    geometry: 'line',
    minPoints: 2,
    label: (name) => `PL ${name}`,
    names: LINE_NAMES,
  },
  {
    type: 'start-line',
    name: 'Start line',
    description: 'Where the attack begins. Crossing it at H-hour starts the clock.',
    geometry: 'line',
    minPoints: 2,
    label: (name) => `SL${name ? ' ' + name : ''}`,
    names: LINE_NAMES,
  },
  {
    type: 'boundary',
    name: 'Boundary',
    description: 'Divides the ground between two units. Each unit owns what happens on its side.',
    geometry: 'line',
    minPoints: 2,
    label: (name) => name || 'BDY',
    names: LINE_NAMES,
    style: { dash: [14, 5, 3, 5] },
  },
  {
    type: 'axis',
    name: 'Axis of advance',
    description:
      'The general direction a unit moves and attacks along. It is a direction, not an exact route: the unit picks its way within it.',
    geometry: 'line',
    minPoints: 2,
    smooth: true,
    label: (name) => name,
    names: ['KESTREL', 'SWIFT', 'HERON', 'PLOVER', 'CURLEW'],
  },
  {
    type: 'objective',
    name: 'Objective',
    description:
      'Ground that must be taken or held. Named so orders can be short: "seize OBJ FALCON".',
    geometry: 'area',
    minPoints: 3,
    smooth: true,
    label: (name) => `OBJ ${name}`,
    names: ['FALCON', 'HAWK', 'OSPREY', 'MERLIN', 'KITE', 'HARRIER', 'RAVEN'],
  },
];

for (const def of BUILT_IN_GRAPHIC_TYPES) registerGraphicType(def);

/** What chinagraph (ink) is, for the Key. Ink is its own item kind, not a graphic type. */
export const CHINAGRAPH = {
  name: 'Chinagraph',
  description:
    'Freehand marking, like grease pencil on talc. Not doctrinal: for quick notes and emphasis.',
  /** Pen colours offered, first is the default. */
  colours: [
    { colour: '#c8372d', name: 'Red' },
    { colour: '#101012', name: 'Black' },
    { colour: '#2f62d9', name: 'Blue' },
  ],
  /** Stroke width in screen pixels when an ink item has none of its own. */
  width: 3.2,
} as const;
