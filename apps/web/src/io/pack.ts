// The Talc Pack: one HTML file holding a board, a static picture of its map and a small viewer.
// It opens anywhere with no network. The viewer is this app's own overlay renderer over a plain
// SVG pan and zoom; MapLibre and milsymbol are not in it (symbols are drawn when the pack is made).

import type { Board, UnitExplanation } from '@talcmap/core';
import { graphicSymbol, isGraphic, isUnit } from '@talcmap/core';
import type { StaticBase, SymbolImage, SymbolSource } from '../overlay/index.js';
import { esc, symbolKey } from '../overlay/index.js';
import type { SymbolExplainer } from '../state/symbols.js';
import { FAVICON } from '../ui/brand.js';

/** Version of the pack payload this build writes and reads. */
export const PACK_VERSION = 1;

/** The data inside a Talc Pack, as JSON in a `<script type="application/json" id="talc-pack">`. */
export interface PackPayload {
  /** Payload version. */
  v: number;
  /** The board, format 2, whole. */
  board: Board;
  /** The map as a static picture: vector (`svg`) or raster (`image`), with its bounds. */
  base: StaticBase;
  /** Name of the map, for the footer. */
  mapName: string;
  /** Unit symbol drawings by `symbolKey`, made when the pack was exported. */
  symbols: Record<string, SymbolImage>;
  /**
   * What each symbol code on the board means, by code, written when the pack was exported. The
   * viewer reads these instead of carrying the symbol table. Absent in packs made without one.
   */
  explanations?: Record<string, UnitExplanation>;
  /** Id of the phase to open at. */
  phase: string;
  /** True to open in brief mode. */
  brief: boolean;
  /** Id of the coordinate formatter for the readout. */
  formatter: string;
  /** Closest zoom the viewer offers. */
  maxZoom: number;
}

/** What {@link buildPack} needs. */
export interface PackInput {
  /** The board. */
  board: Board;
  /** The static base map. */
  base: StaticBase;
  /** Name of the map. */
  mapName: string;
  /** Draws unit symbols. */
  symbols: SymbolSource;
  /** Explains unit symbols. When given, the pack carries an explanation for every code. */
  explain?: SymbolExplainer;
  /** Phase to open at. */
  phaseId: string;
  /** Open in brief mode. */
  brief: boolean;
  /** Coordinate formatter id. */
  formatter: string;
  /** Closest zoom. */
  maxZoom: number;
}

/**
 * Collects every symbol drawing a board needs: each unit with all its text, with its names only
 * and bare. The viewer shows whichever suits the zoom, and the Key uses the bare one.
 * Also collects each graphic that is drawn as a point symbol.
 */
export function packSymbols(board: Board, symbols: SymbolSource): Record<string, SymbolImage> {
  const table: Record<string, SymbolImage> = {};
  for (const item of board.items) {
    if (isGraphic(item)) {
      // Graphics drawn as a point symbol (a checkpoint, a target) need their drawing too.
      const subject = graphicSymbol(item);
      if (subject) table[symbolKey(subject)] ??= symbols(subject);
      continue;
    }
    if (!isUnit(item)) continue;
    table[symbolKey(item)] ??= symbols(item);
    const bare = { sidc: item.sidc, designation: '', higher: '' };
    table[symbolKey(bare)] ??= symbols(bare);
    const named = { sidc: item.sidc, designation: item.designation, higher: item.higher };
    table[symbolKey(named)] ??= symbols(named);
  }
  return table;
}

/** Collects the explanation of every distinct symbol code on a board, without unit names. */
export function packExplanations(
  board: Board,
  explain: SymbolExplainer,
): Record<string, UnitExplanation> {
  const table: Record<string, UnitExplanation> = {};
  for (const item of board.items) {
    if (isUnit(item)) table[item.sidc] ??= explain({ sidc: item.sidc });
  }
  return table;
}

/** Builds the payload for a board. */
export function buildPack(input: PackInput): PackPayload {
  return {
    v: PACK_VERSION,
    board: input.board,
    base: input.base,
    mapName: input.mapName,
    symbols: packSymbols(input.board, input.symbols),
    ...(input.explain ? { explanations: packExplanations(input.board, input.explain) } : {}),
    phase: input.phaseId,
    brief: input.brief,
    formatter: input.formatter,
    maxZoom: input.maxZoom,
  };
}

/** JSON that is safe inside a `<script>` element. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
}

/** The viewer program a pack carries: its script and its styles, as text. */
export interface ViewerAssets {
  /** The viewer's JavaScript, a single classic script. */
  js: string;
  /** The viewer's CSS, with the font inlined. */
  css: string;
}

/** The whole Talc Pack as HTML text. */
export function packHtml(payload: PackPayload, viewer: ViewerAssets): string {
  // A literal "</script" inside the viewer would end its element early.
  const js = viewer.js.replace(/<\/script/gi, '<\\/script');
  const css = viewer.css.replace(/<\/style/gi, '<\\/style');
  return (
    `<!doctype html>\n<html lang="en-GB"><head><meta charset="utf-8">` +
    `<title>${esc(payload.board.title)} · Talcmap</title>` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="generator" content="Talcmap">` +
    `<link rel="icon" href="${FAVICON}">` +
    `<style>${css}</style></head>` +
    `<body><div class="kit" id="kit"></div>` +
    `<script type="application/json" id="talc-pack">${scriptJson(payload)}</script>` +
    `<script>${js}</script></body></html>\n`
  );
}

/** Reads the payload back out of a pack's HTML. Null when there is none. */
export function readPack(html: string): PackPayload | null {
  const match = /<script type="application\/json" id="talc-pack">([\s\S]*?)<\/script>/.exec(html);
  if (!match) return null;
  try {
    const value = JSON.parse(match[1]!) as PackPayload;
    return typeof value === 'object' && value !== null && typeof value.v === 'number'
      ? value
      : null;
  } catch {
    return null;
  }
}

/** The snippet that embeds a pack file in another page. */
export function embedSnippet(fileName: string, title: string): string {
  return `<iframe src="${esc(fileName)}" title="${esc(title)}" width="100%" height="620" style="border:0;border-radius:12px" loading="lazy"></iframe>`;
}
