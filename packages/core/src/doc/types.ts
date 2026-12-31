// The version 2 board document: what a `.talc` file holds and what the app edits in memory.
// The two are the same shape: a board is plain JSON, with no classes and no hidden state.
//
// Forward compatibility: a newer app, or the MCP server, may write fields, item kinds and graphic
// types this version does not know. They are kept untouched through load, edit and save. The
// interfaces below list only what this version understands; extra fields ride along at run time.

import type { LonLat } from '../geo/types.js';

/** The board format version this package reads and writes. */
export const BOARD_VERSION = 2;

/** Which map the plan is drawn over. Discriminated on `kind`; unknown kinds are kept as they are. */
export type Basemap = TrainingAreaBasemap | WorldBasemap | ImageBasemap | UnknownBasemap;

/** The built-in invented Training Area. Works with no map data at all. */
export interface TrainingAreaBasemap {
  kind: 'training-area';
}

/** The real world, drawn from map tiles or an offline region pack. */
export interface WorldBasemap {
  kind: 'world';
  /** Identifier of the map style or region pack to use. Left to the app when absent. */
  style?: string;
}

/** A picture (a scanned map, an air photo) pinned to the ground by its four corners. */
export interface ImageBasemap {
  kind: 'image';
  /** Where the picture is: a data URL, a relative path or a URL. */
  src: string;
  /** Corner positions in the order top-left, top-right, bottom-right, bottom-left. */
  corners: [LonLat, LonLat, LonLat, LonLat];
  /** Display name. */
  name?: string;
  /** Picture width in pixels. */
  width?: number;
  /** Picture height in pixels. */
  height?: number;
}

/** A basemap kind written by a newer version. Kept as it is. */
export interface UnknownBasemap {
  kind: string;
  [key: string]: unknown;
}

/** A saved map view, so the board opens where the author left it. */
export interface BoardView {
  /** Centre of the view. */
  centre: LonLat;
  /** Zoom level on the MapLibre scale (512-pixel tiles). */
  zoom: number;
  /** Rotation in degrees clockwise from north-up. */
  bearing?: number;
}

/** A banner such as "EXERCISE" shown on the board and on every export. */
export interface Marking {
  /** The banner words. */
  text: string;
  /** Banner colour as a CSS colour. */
  colour?: string;
}

/** A talc: one transparent layer of marks. */
export interface Talc {
  /** Unique within the board. */
  id: string;
  /** Name shown in the talc list. */
  name: string;
  /** True when the talc is showing. */
  on: boolean;
  /** True when marks on it cannot be moved or edited. */
  locked?: boolean;
  /** Opacity from 0 to 1. Fully opaque when absent. */
  opacity?: number;
}

/** A phase: one step of the plan. The order of `Board.phases` is the order of play. */
export interface Phase {
  /** Unique within the board, and stable: items refer to phases by this, never by position. */
  id: string;
  /** Name shown on the phase bar. */
  name: string;
  /** What happens, shown in the brief. */
  note: string;
  /** When the phase starts, in minutes relative to H-hour. Negative is before H-hour. */
  offsetMin?: number;
}

/** A unit symbol, with where it is in each phase. */
export interface UnitItem {
  /** Unique within the board. */
  id: string;
  kind: 'unit';
  /** Id of the talc it sits on. */
  talc: string;
  /**
   * Symbol identification code. Number-based 20-digit APP-6D / MIL-STD-2525D codes are preferred;
   * letter-based 15-character APP-6B / 2525C codes also work.
   */
  sidc: string;
  /** Its own name, drawn beside the symbol (unique designation), for example `2`. */
  designation: string;
  /** The formation it belongs to (higher formation), for example `B Coy`. */
  higher: string;
  /** Free notes for the brief. */
  note: string;
  /**
   * Other text amplifiers, keyed by milsymbol option name (`quantity`, `staffComments`,
   * `additionalInformation`, `dtg` and so on). Open: unknown keys are kept.
   */
  mods?: Record<string, unknown>;
  /** Id of this unit's node in the ORBAT, when it has one. */
  orbat?: string;
  /**
   * Position by phase id. A phase with no entry inherits the latest earlier entry, so only moves
   * are stored. `null` means the unit leaves the board at that phase. A unit is off the board
   * before its first entry.
   */
  pos: Record<string, LonLat | null>;
}

/** How a graphic is drawn, where it differs from the default for its type. */
export interface GraphicStyle {
  /** Line colour as a CSS colour. */
  colour?: string;
  /** Line width in screen pixels. */
  width?: number;
  /** Dash pattern in screen pixels, as in SVG `stroke-dasharray`. */
  dash?: number[];
  /** Fill colour as a CSS colour. */
  fill?: string;
}

/** A control measure or other tactical graphic defined by one or more points. */
export interface GraphicItem {
  /** Unique within the board. */
  id: string;
  kind: 'graphic';
  /** Id of the talc it sits on. */
  talc: string;
  /**
   * What it is: a key into the graphic type registry, for example `phase-line`. Types this
   * version does not know are kept and drawn as a plain line.
   */
  type: string;
  /** Its name without any prefix, for example `RED` for PL RED. */
  name: string;
  /** Control points. Their meaning depends on the type. */
  pts: LonLat[];
  /** Id of the first phase it shows in. From the first phase when absent or unknown. */
  from?: string;
  /** Id of the last phase it shows in. To the end when absent or unknown. */
  until?: string;
  /** Drawing overrides. */
  style?: GraphicStyle;
  /** Anything else the type needs (widths, ranges, times). Open: unknown keys are kept. */
  props?: Record<string, unknown>;
}

/** A freehand chinagraph stroke. */
export interface InkItem {
  /** Unique within the board. */
  id: string;
  kind: 'ink';
  /** Id of the talc it sits on. */
  talc: string;
  /** The stroke, in order. */
  pts: LonLat[];
  /** Pen pressure from 0 to 1 for each point, when the pen reported it. Same length as `pts`. */
  pressure?: number[];
  /** Stroke colour as a CSS colour. */
  colour?: string;
  /** Stroke width in screen pixels. */
  width?: number;
  /** Id of the first phase it shows in. From the first phase when absent or unknown. */
  from?: string;
  /** Id of the last phase it shows in. To the end when absent or unknown. */
  until?: string;
}

/** A piece of text on the map. */
export interface LabelItem {
  /** Unique within the board. */
  id: string;
  kind: 'label';
  /** Id of the talc it sits on. */
  talc: string;
  /** The words. */
  text: string;
  /** Where the text is anchored. */
  at: LonLat;
  /** Text size in screen pixels. */
  size?: number;
  /** Text colour as a CSS colour. */
  colour?: string;
  /** Rotation in degrees clockwise. */
  rot?: number;
  /** Id of the first phase it shows in. From the first phase when absent or unknown. */
  from?: string;
  /** Id of the last phase it shows in. To the end when absent or unknown. */
  until?: string;
}

/**
 * An item of a kind this version does not know, written by a newer app or the MCP server.
 * It is never drawn or edited, and is saved back exactly as it was loaded.
 */
export interface UnknownItem {
  /** Unique within the board. */
  id: string;
  /** Some kind other than `unit`, `graphic`, `ink` or `label`. */
  kind: string;
  /** Id of the talc it sits on, when it has one. */
  talc?: string;
  [key: string]: unknown;
}

/** Any item this version understands. A true discriminated union: `switch (item.kind)` narrows. */
export type KnownItem = UnitItem | GraphicItem | InkItem | LabelItem;

/** An item kind this version understands. */
export type KnownItemKind = KnownItem['kind'];

/** Items that show from one phase until another: everything except units. */
export type SpanItem = GraphicItem | InkItem | LabelItem;

/**
 * Anything on a board. Use {@link isUnit}, {@link isGraphic}, {@link isInk}, {@link isLabel} or
 * {@link isKnownItem} to narrow, because an unknown item's `kind` is an open string.
 */
export type Item = KnownItem | UnknownItem;

/** A whole board: the contents of a `.talc` file. */
export interface Board {
  /** Format version. Always 2. */
  v: 2;
  /** Unique id of the board, stable for its whole life. */
  id: string;
  /** Board name. */
  title: string;
  /** Subtitle. */
  sub: string;
  /** When the board was created, as an ISO 8601 string. */
  created: string;
  /** When the board was last changed, as an ISO 8601 string. */
  modified: string;
  /** The map the plan is drawn over. */
  basemap: Basemap;
  /** Saved map view. */
  view?: BoardView;
  /** Banner shown on the board and on exports. */
  marking?: Marking;
  /** Talcs, bottom first: later talcs draw on top. */
  talcs: Talc[];
  /** Id of the talc new marks go on. */
  active: string;
  /** Phases in the order they play. Never empty. */
  phases: Phase[];
  /** H-hour as an ISO 8601 string, when it has been fixed. */
  hHour?: string;
  /** Everything drawn on the board. */
  items: Item[];
  /** Reserved for the ORBAT tree. Kept untouched by this version. */
  orbat?: unknown;
  /** Reserved for the sync matrix. Kept untouched by this version. */
  sync?: unknown;
  /** Data owned by other features, keyed by feature name. Kept untouched. */
  ext?: Record<string, unknown>;
}

const KNOWN_KINDS: readonly string[] = ['unit', 'graphic', 'ink', 'label'];

/** True when the kind is one this version understands. */
export function isKnownKind(kind: string): kind is KnownItemKind {
  return KNOWN_KINDS.includes(kind);
}

/** True for items of a kind this version understands. */
export function isKnownItem(item: Item): item is KnownItem {
  return isKnownKind(item.kind);
}

/** True for unit symbols. */
export function isUnit(item: Item): item is UnitItem {
  return item.kind === 'unit';
}

/** True for control measures and other graphics. */
export function isGraphic(item: Item): item is GraphicItem {
  return item.kind === 'graphic';
}

/** True for freehand chinagraph strokes. */
export function isInk(item: Item): item is InkItem {
  return item.kind === 'ink';
}

/** True for text labels. */
export function isLabel(item: Item): item is LabelItem {
  return item.kind === 'label';
}

/** True for items that show from one phase until another (graphics, ink and labels). */
export function isSpanItem(item: Item): item is SpanItem {
  return item.kind === 'graphic' || item.kind === 'ink' || item.kind === 'label';
}

/** True when the basemap is a georeferenced picture. */
export function isImageBasemap(basemap: Basemap): basemap is ImageBasemap {
  return basemap.kind === 'image';
}
