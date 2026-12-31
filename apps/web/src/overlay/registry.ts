// The overlay's two registries: item kinds (unit, graphic, ink, label, and whatever later stages
// add) and graphic types (phase line, axis, objective...). Each entry says how to draw something,
// how to hit-test it and where its edit handles are. Everything here is pure: no DOM, no state.
//
// A feature registers from its own folder at module load; see docs/ARCHITECTURE.md for a worked
// example. Registering under a key that is already taken replaces the entry.

import type {
  Board,
  GraphicItem,
  GraphicStyle,
  GraphicTypeDef,
  Item,
  LonLat,
  Point,
} from '@talcmap/core';
import { registerGraphicType } from '@talcmap/core';
import type { DisplayMode, LabelLayout } from './layout.js';
import type { Projection } from './projection.js';
import type { SymbolSource } from './symbols.js';

/**
 * Which moment of the plan to draw. Normally just a phase; during playback, part-way from
 * `tween.from` to `phase` with `tween.t` running from 0 to 1.
 */
export interface PhaseView {
  /** The phase shown, or the one being moved to. */
  phase: string;
  /** Present while one phase is sliding into the next. */
  tween?: { from: string; t: number };
}

/** Everything a renderer may read. */
export interface RenderContext {
  /** The board being drawn. */
  board: Board;
  /** Positions to pixels. */
  projection: Projection;
  /** The moment being drawn. */
  phase: PhaseView;
  /** Unit symbol drawings. */
  symbols: SymbolSource;
  /** Multiplier for screen-sized marks: 1 on a wide view, down to 0.6 on a phone. */
  scale: number;
  /** Ids of the selected items. */
  selection: ReadonlySet<string>;
  displayMode?: DisplayMode;
  /** Shared by one frame. Absent when drawing an isolated draft. */
  layout?: LabelLayout;
}

/** What a renderer returns for one item. */
export interface Drawing {
  /** SVG markup. */
  svg: string;
  /** Transform for the item's group. Prefer this to baking a position into `svg`. */
  transform?: string;
  /** Opacity from 0 to 1. */
  opacity?: number;
}

/** A dot the user can drag to reshape an item. */
export interface Handle {
  /** Where it is, in pixels. */
  at: Point;
  /** Which control point: its index for a vertex; for a midpoint, the index a new point would take. */
  index: number;
  /** A control point, or the place between two where a new one can be pulled out. */
  kind: 'vertex' | 'midpoint';
}

/** A handle being dragged: which one, and where to. */
export interface HandleMove {
  /** The handle's index, as its `Handle` gave it. */
  index: number;
  /** A control point, or the gap between two (a new point is being pulled out). */
  kind: 'vertex' | 'midpoint';
  /** Where the pointer is. */
  to: LonLat;
  /** The projection on screen, for handles that work in pixels (a label's size). */
  projection: Projection;
}

/** A short description of an item, for search results, the hover tip and lists. */
export interface ItemDescription {
  /** What it is, for example `2 · Friendly mechanised infantry platoon`. */
  title: string;
  /** A second line, for example the higher formation. */
  detail?: string;
}

/** An extra piece of drawing that belongs to an item but sits at its own depth (a movement trail). */
export interface ExtraDrawing extends Drawing {
  /** Unique among the item's extras. */
  name: string;
  /** Stacking order. */
  z: number;
}

/** How one kind of item is drawn and picked. */
export interface ItemKindDef<T extends Item = Item> {
  /** The `kind` string items of this kind carry. */
  kind: string;
  /** Stacking order, higher on top: areas 0, lines 10, axes 20, ink 30, labels 40, units 50. */
  z: number | ((item: T) => number);
  /**
   * False when the kind looks after its own visibility across phases (units do, through their
   * positions). Otherwise the item's optional `from` and `until` are honoured.
   */
  spans?: boolean;
  /** Projected centre for density-aware symbol sizing. */
  centre?(item: T, ctx: RenderContext): Point | null;
  /** Reserve fixed marks before placing any movable text. */
  reserve?(item: T, ctx: RenderContext): void;
  /** Place captions in priority order after all fixed marks are known. */
  caption?(item: T, ctx: RenderContext): void;
  /** Draws the item, or returns null when it is not showing in this phase. */
  render(item: T, ctx: RenderContext): Drawing | null;
  /** Distance in pixels from a point to the item, or null when it is further than `tolerance`. */
  hitTest(item: T, point: Readonly<Point>, tolerance: number, ctx: RenderContext): number | null;
  /** Markup for the selection highlight, drawn above everything. */
  highlight?(item: T, ctx: RenderContext): string;
  /** Edit handles shown while the item is selected. */
  handles?(item: T, ctx: RenderContext): Handle[];
  /**
   * The item with one of its handles dragged to a new place. Without it the handles cannot be
   * dragged. Called with the item as it was when the drag began.
   */
  reshape?(item: T, move: HandleMove): T;
  /** The item with a control point taken out, or null when that point cannot be removed. */
  removeHandle?(item: T, index: number): T | null;
  /** Other pieces drawn with the item at their own depth. */
  extras?(item: T, ctx: RenderContext): ExtraDrawing[];
  /** Words for search, lists and the hover tip. */
  describe?(item: T, board: Board): ItemDescription;
  /** A position that stands for the item (search flies here). */
  anchor?(item: T, board: Board, phaseId: string): LonLat | null;
}

const kinds = new Map<string, ItemKindDef>();

/** Adds an item kind, or replaces the one registered under the same `kind`. */
export function registerItemKind<T extends Item>(def: ItemKindDef<T>): void {
  // The registry hands each definition only items whose `kind` matches, so widening is safe.
  kinds.set(def.kind, def as unknown as ItemKindDef);
}

/** The definition for a kind, or undefined when this build cannot draw it. */
export function itemKind(kind: string): ItemKindDef | undefined {
  return kinds.get(kind);
}

/** Every registered item kind, in the order they were registered. */
export function itemKinds(): ItemKindDef[] {
  return [...kinds.values()];
}

// ---------- graphic types ----------

/** A graphic's style with every field filled in. */
export interface ResolvedStyle {
  /** Line colour. */
  colour: string;
  /** Line width in pixels. */
  width: number;
  /** Dash pattern, or null for a solid line. */
  dash: number[] | null;
  /** Fill colour, or null for none. */
  fill: string | null;
}

/** What a graphic renderer is given besides the item and its projected points. */
export interface GraphicContext extends RenderContext {
  /** The item's style over the type's default, with fallbacks filled in. */
  style: ResolvedStyle;
  /** The label to draw: `PL RED`, `OBJ FALCON`. */
  label: string;
}

/** One editable field in the inspector, described as data so a type needs no UI code. */
export type InspectorField =
  | {
      /** A single line of text. */
      kind: 'text';
      /** Path of the value in the item, for example `name` or `props.callsign`. */
      key: string;
      /** Field label. */
      label: string;
      /** Longest value allowed. */
      maxLength?: number;
      /** Force upper case as the user types. */
      upper?: boolean;
      /** Placeholder text. */
      placeholder?: string;
    }
  | {
      /** One of a few options, shown as a segmented control. */
      kind: 'choice';
      /** Path of the value in the item. */
      key: string;
      /** Field label. */
      label: string;
      /** The options. */
      options: readonly { value: string; label: string; swatch?: string }[];
      /** The option shown as chosen while the item has no value. */
      default?: string;
    }
  | {
      /** A number. */
      kind: 'number';
      /** Path of the value in the item. */
      key: string;
      /** Field label. */
      label: string;
      /** Smallest value. */
      min?: number;
      /** Largest value. */
      max?: number;
      /** Step. */
      step?: number;
    };

/**
 * A graphic type: core's description of it (name, plain-English explanation, geometry, names,
 * default style) plus how to draw, pick and edit it.
 */
export interface GraphicDef extends GraphicTypeDef {
  /** Icon name for menus and the Key. */
  icon?: string;
  /** Stacking order within graphics. Defaults to 0 for areas and 10 for lines. */
  z?: number;
  /** SVG markup for the graphic. `pts` are its control points in pixels. */
  render(graphic: GraphicItem, pts: Point[], ctx: GraphicContext): string;
  /**
   * The line the graphic follows, in pixels: used for the selection outline and for hit-testing
   * when `hitTest` is absent. Closed for area types.
   */
  outline(graphic: GraphicItem, pts: Point[], ctx: RenderContext): Point[];
  /** Whether the outline is a closed shape. Defaults to true for area types. */
  outlineClosed?: boolean;
  /** Distance from a point to the graphic, or null for a miss. Defaults to the outline. */
  hitTest?(
    graphic: GraphicItem,
    pts: Point[],
    point: Readonly<Point>,
    tolerance: number,
    ctx: RenderContext,
  ): number | null;
  /** Edit handles. Defaults to one per control point and one between each pair. */
  handles?(graphic: GraphicItem, pts: Point[], ctx: RenderContext): Handle[];
  /** Markup for the selection highlight. Defaults to a dashed line along the outline. */
  highlight?(graphic: GraphicItem, pts: Point[], ctx: RenderContext): string;
  /** The graphic with a handle dragged. Defaults to moving or adding a control point. */
  reshape?(graphic: GraphicItem, move: HandleMove): GraphicItem;
  /** The graphic with a control point removed, or null when it cannot be. */
  removeHandle?(graphic: GraphicItem, index: number): GraphicItem | null;
  /** Markup for the preview while the graphic is being drawn. Defaults to a dashed outline. */
  draft?(pts: Point[], ctx: RenderContext): string;
  /** Inspector fields beyond the standard ones (talc, shows from, shows until). */
  fields?: readonly InspectorField[];
}

const graphics = new Map<string, GraphicDef>();

/**
 * Adds a graphic type end to end: core learns its name, label and geometry (so boards, GeoJSON
 * and `nextGraphicName` know it), and the overlay learns how to draw it.
 */
export function registerGraphic(def: GraphicDef): void {
  registerGraphicType(def);
  graphics.set(def.type, def);
}

/** The drawing definition for a graphic type, or undefined for types this build does not know. */
export function graphicDef(type: string): GraphicDef | undefined {
  return graphics.get(type);
}

/** Every graphic type that can be drawn, in the order they were registered. */
export function graphicDefs(): GraphicDef[] {
  return [...graphics.values()];
}

/** Fills in a graphic's style: its own, over its type's, over the house defaults. */
export function resolveStyle(
  own: GraphicStyle | undefined,
  typeDefault: GraphicStyle | undefined,
  fallback: ResolvedStyle = { colour: '#101012', width: 2, dash: null, fill: null },
): ResolvedStyle {
  const merged = { ...typeDefault, ...own };
  const dash = Array.isArray(merged.dash) && merged.dash.every((n) => Number.isFinite(n) && n >= 0);
  return {
    colour: typeof merged.colour === 'string' ? merged.colour : fallback.colour,
    width:
      typeof merged.width === 'number' && merged.width > 0 && merged.width < 64
        ? merged.width
        : fallback.width,
    dash: dash && merged.dash!.length ? merged.dash! : fallback.dash,
    fill: typeof merged.fill === 'string' ? merged.fill : fallback.fill,
  };
}
