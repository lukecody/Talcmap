import type { GraphicItem, LonLat, Point, TacticalGraphic } from '../src/index.js';
import { DRAW_RULES, derivePoints, localPlane } from '../src/index.js';

/** The latitudes every generator is checked at. */
export const ORIGINS: readonly (readonly [string, LonLat])[] = [
  ['the equator', [0.02, 0.03]],
  ['51°N', [-1.83, 51.18]],
  ['60°N', [10.72, 59.91]],
];

/**
 * Where a user would click to draw a graphic of each rule, in metres on a plane with y south.
 * Deliberately not round numbers, so nothing sits exactly on a threshold.
 */
export function clicks(row: TacticalGraphic): Point[] {
  switch (row.rule) {
    case 'line':
      return [
        [-913, 211],
        [-187, -143],
        [402, 96],
        [987, -231],
      ];
    case 'area':
      return [
        [-611, 307],
        [-702, -289],
        [13, -517],
        [688, -203],
        [571, 398],
      ];
    case 'axis':
      return [
        [-1021, 389],
        [-97, 203],
        [873, -411],
      ];
    case 'point':
    case 'ring':
      return [[37, -19]];
    case 'sector':
      return [
        [37, -19],
        [-611, -1203],
        [893, -1087],
      ];
    default:
      return [
        [-507, 113],
        [489, -67],
      ];
  }
}

/** A graphic of a catalogue type, drawn at an origin the way the editor's tool would draw it. */
export function sample(
  row: TacticalGraphic,
  origin: Readonly<LonLat>,
  name = 'RED',
  props?: Record<string, unknown>,
): GraphicItem {
  const plane = localPlane(origin);
  const pts = derivePoints(row, clicks(row)).map((p) => plane.from(p));
  return {
    id: `g-${row.type}`,
    kind: 'graphic',
    talc: 't1',
    type: row.type,
    name,
    pts,
    ...(row.rule === 'ring' ? { props: { r1: 800, r2: 1600, ...props } } : props ? { props } : {}),
  };
}

/** How many points a rule's graphic has once drawn from the canned clicks. */
export function expectedPoints(row: TacticalGraphic): number {
  const spec = DRAW_RULES[row.rule];
  return spec.open ? clicks(row).length + (spec.trailing ?? 0) : spec.points;
}
