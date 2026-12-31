// A board as one self-contained SVG picture: the static base map with the plan drawn over it.
// Pure (no DOM), so exporters, library previews and tests all use it.

import type { Board, Bounds } from '@talcmap/core';
import type { PhaseView, Projection, StaticBase, SymbolSource } from '../overlay/index.js';
import {
  baseNodes,
  colour,
  esc,
  fitView,
  mercatorProjection,
  num,
  renderScene,
  sceneToSvg,
} from '../overlay/index.js';

/** What {@link boardPicture} draws. */
export interface PictureInput {
  /** The board. */
  board: Board;
  /** The static base map (a basemap's `snapshot()`). */
  base: StaticBase;
  /** The view to draw. Its width and height are the picture's. */
  projection: Projection;
  /** Id of the phase to show. */
  phaseId: string;
  /** Optional movement from the previous phase, using the live editor’s interpolation. */
  tween?: PhaseView['tween'];
  /** Physical output pixels per logical pixel. Keeps high-resolution sheet marks sharp. */
  pixelRatio?: number;
  /** Unit symbol drawings. */
  symbols: SymbolSource;
  /** CSS for a `<style>` element, typically an `@font-face` rule with the font inlined. */
  css?: string;
  /** Set false to leave the base map's text labels out (tiny previews). */
  labels?: boolean;
  /** Set false to leave the marking banner out. */
  marking?: boolean;
}

/** Markup for the marking banner, centred at the top of a view `width` pixels wide. */
export function markingMarkup(board: Board, width: number): string {
  const marking = board.marking;
  if (!marking?.text) return '';
  const text = marking.text.toUpperCase();
  const w = Math.min(width - 16, text.length * 7.4 + 28);
  const x = width / 2;
  return (
    `<rect x="${num(x - w / 2)}" y="8" width="${num(w)}" height="22" rx="4" fill="${colour(marking.colour, '#c8372d')}"/>` +
    `<text x="${num(x)}" y="19.5" font-size="11.5" font-weight="600" letter-spacing=".08em" fill="#fff" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>`
  );
}

/** Markup for the map data's credit line, small in the bottom right corner of the picture. */
export function attributionMarkup(text: string | undefined, width: number, height: number): string {
  if (!text) return '';
  const w = Math.min(width - 12, text.length * 5.2 + 12);
  return (
    `<rect x="${num(width - w - 6)}" y="${num(height - 22)}" width="${num(w)}" height="16" rx="4" fill="#fdfdfd" fill-opacity=".85"/>` +
    `<text x="${num(width - 12)}" y="${num(height - 14)}" font-size="10" fill="#55565c" text-anchor="end" dominant-baseline="central">${esc(text)}</text>`
  );
}

/** The board as SVG text, `projection.width` by `projection.height` pixels. */
export function boardPicture(input: PictureInput): string {
  const { board, base, projection } = input;
  const w = projection.width;
  const h = projection.height;
  const ratio = input.pixelRatio ?? 1;
  const plan = renderScene({
    board,
    projection,
    phase: { phase: input.phaseId, tween: input.tween },
    symbols: input.symbols,
    displayMode: input.labels === false ? 'briefing' : 'military',
    baseLabels: input.labels === false ? undefined : base.labels,
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w * ratio)}" height="${num(h * ratio)}" viewBox="0 0 ${num(w)} ${num(h)}">` +
    `<style>text{font-family:Geist,system-ui,sans-serif}${input.css ?? ''}</style>` +
    `<rect width="100%" height="100%" fill="${colour(base.background, '#eceef1')}"/>` +
    sceneToSvg(baseNodes(base, projection, false)) +
    sceneToSvg(plan) +
    (input.labels === false ? '' : attributionMarkup(base.attribution, w, h)) +
    (input.marking === false ? '' : markingMarkup(board, w)) +
    `</svg>`
  );
}

/** A projection that fits `bounds` into a picture of the given size. */
export function pictureProjection(bounds: Bounds, width: number, height: number): Projection {
  return mercatorProjection(fitView(bounds, width, height, 1), width, height);
}
