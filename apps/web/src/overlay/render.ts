// The overlay renderer: a board, a moment of the plan and a projection in; a scene out. Pure, so
// the editor, the Talc Pack viewer and every exporter draw the plan with the same code.

import type { Board, Item, Point, Talc } from '@talcmap/core';
import { phaseIndex, trainingAreaBounds } from '@talcmap/core';
import type { BaseLabel } from './base.js';
import { baseLabelNode } from './base.js';
import { box, LabelLayout, type DisplayMode } from './layout.js';
import { distToSegment } from './geometry.js';
import type { Projection } from './projection.js';
import type { Handle, ItemKindDef, PhaseView, RenderContext } from './registry.js';
import { itemKind } from './registry.js';
import type { SceneNode } from './scene.js';
import { num } from './scene.js';
import type { SymbolSource } from './symbols.js';

/** What a scene is drawn from. */
export interface SceneInput {
  /** A device preference. Exports and viewers open with full detail. */
  displayMode?: DisplayMode;
  /** The board. */
  board: Board;
  /** Positions to pixels. */
  projection: Projection;
  /** The moment of the plan. */
  phase: PhaseView;
  /** Unit symbol drawings. */
  symbols: SymbolSource;
  /** Ids of the selected items. */
  selection?: Iterable<string>;
  /** Draw edit handles on the selected items (the editor does; viewers and exports do not). */
  handles?: boolean;
  /** Geographic labels are placed last, underneath the plan. */
  baseLabels?: readonly BaseLabel[];
  /** Draw only the items this accepts. */
  filter?: (item: Item) => boolean;
}

/** What was hit. */
export interface Hit {
  /** Id of the item. */
  id: string;
  /** The item itself, one of its control points, or the gap between two. */
  part: 'body' | 'vertex' | 'midpoint';
  /** For `vertex` and `midpoint`, the handle's index. Otherwise 0. */
  index: number;
  /** How far the point was from it, in pixels. */
  distance: number;
}

/** Options for {@link hitTest}. */
export interface HitOptions {
  /** How close counts as a hit, in pixels. Use more for a finger than for a mouse. */
  tolerance?: number;
  /** Also test the edit handles of the selected items; they win over bodies. */
  handles?: boolean;
  /** Consider only the items this accepts (skip locked talcs, say). */
  filter?: (item: Item) => boolean;
}

/** The multiplier for screen-sized marks in a view this wide: 1 from 1000 px up, 0.6 at 600 px. */
export function screenScale(width: number): number {
  return Math.max(0.6, Math.min(1, width / 1000));
}

/** The context renderers are given for a scene. */
export function sceneContext(input: SceneInput): RenderContext {
  return {
    board: input.board,
    displayMode: input.displayMode ?? 'military',
    projection: input.projection,
    phase: input.phase,
    symbols: input.symbols,
    scale: screenScale(input.projection.width),
    selection: new Set(input.selection ?? []),
  };
}

interface Drawable {
  item: Item;
  def: ItemKindDef;
  z: number;
  talc: number;
  order: number;
  opacity: number;
}

function spanShows(board: Board, item: Item, phase: PhaseView): boolean {
  const record = item as Record<string, unknown>;
  const from = typeof record['from'] === 'string' ? phaseIndex(board, record['from']) : -1;
  const until = typeof record['until'] === 'string' ? phaseIndex(board, record['until']) : -1;
  const shows = (id: string): boolean => {
    const i = phaseIndex(board, id);
    return i >= 0 && (from < 0 || i >= from) && (until < 0 || i <= until);
  };
  return shows(phase.phase) || (phase.tween !== undefined && shows(phase.tween.from));
}

/** The items to draw, bottom first: by depth, then by talc (lower talcs underneath), then by age. */
function drawables(input: SceneInput): Drawable[] {
  const { board } = input;
  const talcs = new Map<string, { talc: Talc; index: number }>();
  board.talcs.forEach((talc, index) => talcs.set(talc.id, { talc, index }));
  const out: Drawable[] = [];
  board.items.forEach((item, order) => {
    const def = itemKind(item.kind);
    const entry = typeof item.talc === 'string' ? talcs.get(item.talc) : undefined;
    if (!def || !entry?.talc.on) return;
    if (input.filter && !input.filter(item)) return;
    if (def.spans !== false && !spanShows(board, item, input.phase)) return;
    const opacity = entry.talc.opacity;
    out.push({
      item,
      def,
      z: typeof def.z === 'function' ? def.z(item) : def.z,
      talc: entry.index,
      order,
      opacity: typeof opacity === 'number' ? Math.max(0, Math.min(1, opacity)) : 1,
    });
  });
  return out.sort((a, b) => a.z - b.z || a.talc - b.talc || a.order - b.order);
}

function arrange(ctx: RenderContext, list: Drawable[]): LabelLayout {
  const layout = new LabelLayout(ctx.displayMode);
  ctx.layout = layout;
  // Anchor margins to the sheet, not the window, so a fast pan translates
  // names and their hit regions together. Allow space below a portrait sheet.
  if (ctx.board.basemap.kind === 'training-area') {
    const [west, south, east, north] = trainingAreaBounds();
    const [left, top] = ctx.projection.project([west, north]);
    const [right, bottom] = ctx.projection.project([east, south]);
    const w = ctx.projection.width,
      h = ctx.projection.height;
    layout.sheet = box(
      (left + right) / 2,
      (top + bottom) / 2,
      Math.max(right - left - 8, w - 44),
      Math.max(bottom - top - 4, h - 160),
    );
    // The left grid gutter overlays the sheet on narrow phones.
    if (w <= 560) layout.sheet.left += 15;
  }
  for (const d of list) {
    if (!d.def.centre || d.opacity <= 0) continue;
    const at = d.def.centre(d.item, ctx);
    if (at) layout.centres.add(box(at[0], at[1], 0, 0), at);
  }
  for (const d of list) if (d.opacity > 0) d.def.reserve?.(d.item, ctx);
  for (const d of list) if (d.opacity > 0) d.def.caption?.(d.item, ctx);
  return layout;
}

function handleMarkup(handle: Handle): string {
  const [x, y] = handle.at;
  return handle.kind === 'vertex'
    ? `<circle cx="${num(x)}" cy="${num(y)}" r="5.5" fill="#fff" stroke="#2f62d9" stroke-width="2"/>`
    : `<circle cx="${num(x)}" cy="${num(y)}" r="3.6" fill="#2f62d9" fill-opacity=".45" stroke="#fff" stroke-width="1.2"/>`;
}

/**
 * Draws the board at one moment. The result is ordered bottom to top; every node has a stable
 * key (`i:<item id>` for items), so a live view can patch what changed.
 */
export function renderScene(input: SceneInput): SceneNode[] {
  const ctx = sceneContext(input);
  const layered: { z: number; seq: number; node: SceneNode }[] = [];
  let seq = 0;
  let selection = '';
  const list = drawables(input);
  const layout = arrange(ctx, list);
  for (const d of list) {
    const drawing = d.def.render(d.item, ctx);
    if (!drawing) continue;
    const opacity = (drawing.opacity ?? 1) * d.opacity;
    const node: SceneNode = { key: `i:${d.item.id}`, svg: drawing.svg };
    if (drawing.transform) node.transform = drawing.transform;
    if (opacity < 1) node.opacity = opacity;
    layered.push({ z: d.z, seq: seq++, node });
    for (const extra of d.def.extras?.(d.item, ctx) ?? []) {
      const extraNode: SceneNode = { key: `x:${d.item.id}:${extra.name}`, svg: extra.svg };
      if (extra.transform) extraNode.transform = extra.transform;
      const extraOpacity = (extra.opacity ?? 1) * d.opacity;
      if (extraOpacity < 1) extraNode.opacity = extraOpacity;
      layered.push({ z: extra.z, seq: seq++, node: extraNode });
    }
    if (ctx.selection.has(d.item.id)) {
      selection += d.def.highlight?.(d.item, ctx) ?? '';
      if (input.handles) {
        for (const handle of d.def.handles?.(d.item, ctx) ?? []) selection += handleMarkup(handle);
      }
    }
  }
  const nodes = layered.sort((a, b) => a.z - b.z || a.seq - b.seq).map((entry) => entry.node);
  if (input.baseLabels?.length)
    nodes.unshift(baseLabelNode(input.baseLabels, input.projection, layout));
  if (selection) nodes.push({ key: 'selection', svg: selection });
  return nodes;
}

/**
 * Finds what is under a point of the view, top-most first. With `handles`, the edit handles of
 * the selected items are tried before anything else (control points before midpoints).
 */
export function hitTest(
  input: SceneInput,
  point: Readonly<Point>,
  options: HitOptions = {},
): Hit | null {
  const tolerance = options.tolerance ?? 6;
  const ctx = sceneContext(input);
  const visible = drawables(input);
  const list = options.filter ? visible.filter((d) => options.filter!(d.item)) : visible;
  const layout = arrange(ctx, visible);
  if (options.handles) {
    let best: Hit | null = null;
    for (const d of list) {
      if (!ctx.selection.has(d.item.id)) continue;
      for (const handle of d.def.handles?.(d.item, ctx) ?? []) {
        const distance = Math.hypot(handle.at[0] - point[0], handle.at[1] - point[1]);
        const reach = tolerance + (handle.kind === 'vertex' ? 6 : 3);
        if (distance > reach) continue;
        const better =
          !best ||
          (handle.kind === 'vertex' && best.part !== 'vertex') ||
          (handle.kind === best.part && distance < best.distance);
        if (better) best = { id: d.item.id, part: handle.kind, index: handle.index, distance };
      }
    }
    if (best) return best;
  }
  let nearest: Hit | null = null;
  for (let i = list.length - 1; i >= 0; i--) {
    const d = list[i]!;
    const caption = layout.captions.get(d.item.id);
    if (!caption) continue;
    // A leader can be tapped in the space between a frame and its label.
    // The actual map features take precedence wherever the line crosses one.
    if (caption.leader) {
      const distance = distToSegment(point, ...caption.leader);
      if (distance <= tolerance / 2 && (!nearest || distance < nearest.distance))
        nearest = { id: d.item.id, part: 'body', index: 0, distance };
    }
    for (const bounds of [caption.bounds, caption.secondary]) {
      if (
        bounds &&
        point[0] >= bounds.left &&
        point[0] <= bounds.right &&
        point[1] >= bounds.top &&
        point[1] <= bounds.bottom
      )
        return { id: d.item.id, part: 'body', index: 0, distance: 0 };
    }
  }
  // A nearby frame's touch tolerance must not steal a tap directly on another name.
  for (let i = list.length - 1; i >= 0; i--) {
    const d = list[i]!;
    const distance = d.def.hitTest(d.item, point, tolerance, ctx);
    if (distance !== null) return { id: d.item.id, part: 'body', index: 0, distance };
  }
  return nearest;
}

/** A projection-independent check that a point of the view is inside it. */
export function inView(projection: Projection, point: Readonly<Point>, margin = 0): boolean {
  return (
    point[0] >= -margin &&
    point[1] >= -margin &&
    point[0] <= projection.width + margin &&
    point[1] <= projection.height + margin
  );
}
