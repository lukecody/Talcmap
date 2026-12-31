// Small drawings of each graphic type, for the palette and the Key. They are made by the same
// generators that draw the map, from a few points laid out in a 240 x 150 box, so a thumbnail can
// never show something different from what the tool draws. Pure.

import type { DrawRule, Point, Shape, TacticalGraphic } from '@talcmap/core';
import { derivePoints, svgPath, tacticalShape } from '@talcmap/core';
import { esc, num } from '../../overlay/index.js';

/** Size of the box thumbnails are laid out in. */
export const THUMB_BOX = { width: 240, height: 150 } as const;

const BY_RULE: Record<DrawRule, Point[]> = {
  line: [
    [25, 84],
    [95, 64],
    [215, 82],
  ],
  area: [
    [45, 32],
    [190, 30],
    [200, 100],
    [120, 114],
    [40, 96],
  ],
  axis: [
    [25, 108],
    [105, 72],
    [212, 62],
  ],
  bar: [
    [150, 116],
    [150, 34],
  ],
  hook: [
    [35, 98],
    [165, 98],
  ],
  two: [
    [40, 84],
    [200, 66],
  ],
  fan: [
    [40, 36],
    [205, 44],
    [150, 124],
  ],
  four: [
    [75, 112],
    [165, 112],
  ],
  flanks: [
    [18, 75],
    [222, 75],
  ],
  turn: [
    [45, 112],
    [195, 52],
  ],
  seize: [
    [58, 52],
    [196, 106],
  ],
  point: [[120, 75]],
  ring: [[120, 75]],
  sector: [
    [50, 126],
    [110, 26],
    [205, 84],
  ],
};

const BY_SHAPE: Record<string, Point[]> = {
  circuit: [
    [120, 75],
    [170, 75],
  ],
  round: [
    [120, 75],
    [170, 75],
  ],
  roadblock: [
    [92, 116],
    [148, 34],
  ],
  lane: [
    [45, 75],
    [195, 75],
  ],
  follow: [
    [24, 75],
    [216, 75],
  ],
  fix: [
    [28, 82],
    [212, 68],
  ],
};

function drawn(row: TacticalGraphic): Shape | null {
  if (row.rule === 'ring') {
    const ring = (r: number): Point[] =>
      Array.from({ length: 40 }, (_, i): Point => {
        const a = (i / 40) * Math.PI * 2;
        return [120 + Math.cos(a) * r, 75 + Math.sin(a) * r];
      });
    return {
      paths: [
        { d: ring(62), closed: true },
        { d: ring(32), closed: true },
        {
          d: [
            [112, 75],
            [128, 75],
          ],
        },
        {
          d: [
            [120, 67],
            [120, 83],
          ],
        },
      ],
      labels: [],
    };
  }
  if (row.rule === 'sector') {
    const arc = (r: number): Point[] =>
      Array.from({ length: 13 }, (_, i): Point => {
        const a = ((-118 + (i / 12) * 76) * Math.PI) / 180;
        return [60 + Math.cos(a) * r, 136 + Math.sin(a) * r];
      });
    return {
      paths: [{ d: [...arc(120), ...arc(46).reverse()], closed: true, fill: 'tint' }],
      labels: [],
    };
  }
  const clicks = (row.shape && BY_SHAPE[row.shape]) || BY_RULE[row.rule];
  return tacticalShape({ type: row.type, name: '' }, derivePoints(row, clicks), 2);
}

const shapes = new Map<string, Shape | null>();

function shapeFor(row: TacticalGraphic): Shape | null {
  if (!shapes.has(row.type)) shapes.set(row.type, row.rule === 'point' ? null : drawn(row));
  return shapes.get(row.type) ?? null;
}

function paths(shape: Shape, ink: string, width: number, fixed: boolean): string {
  const keep = fixed ? ' vector-effect="non-scaling-stroke"' : '';
  let out = '';
  for (const p of shape.paths) {
    if (p.d.length < 2) continue;
    const fill = p.fill === 'solid' ? ink : p.fill === 'tint' ? ink : 'none';
    const wash = p.fill === 'tint' ? ' fill-opacity=".07"' : '';
    const dash = p.dash ? ` stroke-dasharray="${fixed ? '2 1.6' : '14 10'}"` : '';
    out += `<path d="${svgPath(p.d, p.closed === true, 0)}" fill="${fill}"${wash} stroke="${ink}" stroke-width="${num(p.hair ? width * 0.5 : width, 2)}"${dash} stroke-linejoin="round" stroke-linecap="${p.dash ? 'butt' : 'round'}"${keep}/>`;
  }
  return out;
}

/**
 * A thumbnail of a graphic type as a complete `<svg>`, or an empty string for point symbols (ask
 * the symbol source for those).
 */
export function thumbnail(row: TacticalGraphic, width = 72, ink = 'currentColor'): string {
  const shape = shapeFor(row);
  if (!shape) return '';
  const height = (width * THUMB_BOX.height) / THUMB_BOX.width;
  let body = paths(shape, row.colour ?? ink, 4.6, false);
  for (const l of shape.labels) {
    const rot = l.rot ? ` transform="rotate(${num(l.rot)} ${num(l.at[0])} ${num(l.at[1])})"` : '';
    body += `<text x="${num(l.at[0])}" y="${num(l.at[1])}" font-size="${num((l.size ?? 11.5) * 2.3)}" font-weight="700" fill="${row.colour ?? ink}" text-anchor="middle" dominant-baseline="central"${rot}>${esc(l.text)}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${THUMB_BOX.width} ${THUMB_BOX.height}" aria-hidden="true">${body}</svg>`;
}

/** The same drawing as paths for an 18 x 18 icon box (see ui/Icon.tsx), without its text. */
export function iconPaths(row: TacticalGraphic): string {
  const shape = shapeFor(row);
  if (!shape) return '';
  return `<g transform="translate(0 3.4) scale(.075)">${paths(shape, 'currentColor', 1.5, true)}</g>`;
}
