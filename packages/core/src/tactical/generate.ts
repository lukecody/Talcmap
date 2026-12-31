// From a graphic on a board to its drawn shape: on a flat plane for the screen, or in longitude
// and latitude for exporters. Both go through the same generators, so a KML or PDF made later
// shows what the editor shows.

import { graphicLabel } from '../doc/graphics.js';
import type { GraphicItem } from '../doc/types.js';
import { formatDistance } from '../geo/angles.js';
import { mercatorProject, mercatorUnproject } from '../geo/mercator.js';
import { destination } from '../geo/sphere.js';
import type { LonLat, Point } from '../geo/types.js';
import type { GraphicSide } from './catalogue.js';
import { graphicPlanned, graphicSide, graphicSidc, tacticalGraphic } from './catalogue.js';
import {
  limitText,
  rangeCircle,
  ringRadii,
  sectorArc,
  sectorOf,
  sectorOutline,
  sectorSweep,
} from './range.js';
import type { Shape } from './shapes.js';
import { SHAPES } from './shapes.js';

/** What the generators need to know about a graphic. A board `GraphicItem` fits. */
export type GraphicSubject = Pick<GraphicItem, 'type' | 'name' | 'pts' | 'props'>;

/**
 * The shape of a catalogued graphic from its control points on a flat plane with y down (screen
 * pixels, say). `k` is the number of plane units in one screen pixel. Null for types that are not
 * drawn by a plane generator: unknown types, point symbols, range rings and arcs.
 */
export function tacticalShape(
  graphic: Pick<GraphicItem, 'type' | 'name'>,
  pts: readonly Readonly<Point>[],
  k = 1,
): Shape | null {
  const row = tacticalGraphic(graphic.type);
  const make = row?.shape ? SHAPES[row.shape] : undefined;
  if (!row || !make) return null;
  return make({ pts, k, label: graphicLabel(graphic), name: graphic.name }, row.options ?? {});
}

/** A flat plane laid over the ground near a position: metres, x east, y SOUTH (as on a screen). */
export interface LocalPlane {
  /** A position to plane coordinates. */
  to: (p: Readonly<LonLat>) => Point;
  /** Plane coordinates back to a position. */
  from: (xy: Readonly<Point>) => LonLat;
}

/**
 * A plane that matches what a Web Mercator map shows around `origin`: angles are true, and
 * distances are ground metres at the origin's latitude. Shapes built on it look the same on the
 * map at any latitude.
 */
export function localPlane(origin: Readonly<LonLat>): LocalPlane {
  const o = mercatorProject(origin);
  const scale = Math.max(0.01, Math.cos((origin[1] * Math.PI) / 180));
  return {
    to: (p) => {
      const m = mercatorProject(p);
      return [(m[0] - o[0]) * scale, -(m[1] - o[1]) * scale];
    },
    from: (xy) => mercatorUnproject([o[0] + xy[0] / scale, o[1] - xy[1] / scale]),
  };
}

/** One line of a generated graphic, in longitude and latitude. */
export interface GeneratedPath {
  /** The positions. A closed path does not repeat its first position. */
  pts: LonLat[];
  /** True when it closes back to its first position. */
  closed: boolean;
  /** Filled with the line colour, or with a faint wash of it. */
  fill?: 'solid' | 'tint';
  /** Dashed. */
  dash?: boolean;
  /** Thinner than the graphic's line. */
  hair?: boolean;
}

/** One piece of text of a generated graphic. */
export interface GeneratedLabel {
  /** Where it goes. */
  at: LonLat;
  /** The words. */
  text: string;
  /** Rotation in degrees clockwise as seen on a north-up map. */
  rot?: number;
  /** Which part of the text sits on `at`. The middle when absent. */
  anchor?: 'start' | 'end';
}

/** A graphic as generated geometry. */
export interface GeneratedGraphic {
  /** Lines, bottom first. */
  paths: GeneratedPath[];
  /** Text. */
  labels: GeneratedLabel[];
  /** For point symbols: the APP-6D / 2525D code to draw at the graphic's one position. */
  sidc?: string;
  /** Whose it is. */
  side: GraphicSide;
  /** True when it is planned: draw every line dashed. */
  planned: boolean;
}

/** Options for {@link generateGraphic}. */
export interface GenerateOptions {
  /**
   * Ground metres in one screen pixel at the scale the result will be shown. Sets the size of
   * marks that are screen-sized: arrowheads on lines, wire crosses, the gap between a line and
   * its label. Defaults to 5, about 1:19 000 on a screen.
   */
  metresPerPixel?: number;
}

/**
 * Generates a graphic's geometry in longitude and latitude from its control points. Null for a
 * type the catalogue does not hold (draw those as a plain line through `pts`).
 */
export function generateGraphic(
  graphic: GraphicSubject,
  options: GenerateOptions = {},
): GeneratedGraphic | null {
  const row = tacticalGraphic(graphic.type);
  if (!row) return null;
  const base = {
    side: graphicSide(graphic.props),
    planned: graphicPlanned(graphic.props),
  };
  const origin = graphic.pts[0];
  if (!origin) return { paths: [], labels: [], ...base };
  if (row.rule === 'ring') {
    const radii = ringRadii(graphic.props);
    return {
      paths: radii.map((r) => ({ pts: rangeCircle(origin, r), closed: true })),
      labels: radii.map((r) => ({
        at: destination(origin, 0, r),
        text: graphic.name ? `${graphic.name} ${formatDistance(r)}` : formatDistance(r),
      })),
      ...base,
    };
  }
  if (row.rule === 'sector') {
    const sector = sectorOf(graphic.pts, graphic.props);
    if (!sector) return { paths: [], labels: [], ...base };
    const middle = sector.left + sectorSweep(sector) / 2;
    // Text along a limit reads from the weapon outwards, turned the right way up.
    const alongLimit = (bearing: number): number => {
      const screen = (((bearing - 90) % 360) + 360) % 360;
      if (screen > 90 && screen < 270) return screen - 180;
      return screen >= 270 ? screen - 360 : screen;
    };
    const labels: GeneratedLabel[] = [
      {
        at: destination(origin, sector.left, sector.max * 0.62),
        text: limitText(sector.left),
        rot: alongLimit(sector.left),
      },
      {
        at: destination(origin, sector.right, sector.max * 0.62),
        text: limitText(sector.right),
        rot: alongLimit(sector.right),
      },
      { at: destination(origin, middle, sector.max), text: formatDistance(sector.max) },
    ];
    if (sector.min > 0) {
      labels.push({
        at: destination(origin, middle, sector.min),
        text: formatDistance(sector.min),
      });
    }
    if (graphic.name) {
      labels.push({
        at: destination(origin, middle, (sector.max + sector.min) / 2),
        text: graphic.name,
      });
    }
    return {
      paths: [{ pts: sectorOutline(origin, sector), closed: true, fill: 'tint' }],
      labels,
      ...base,
    };
  }
  if (row.rule === 'point') {
    const sidc = graphicSidc(graphic.type, graphic.props);
    return { paths: [], labels: [], ...(sidc ? { sidc } : {}), ...base };
  }
  const plane = localPlane(origin);
  const shape = tacticalShape(graphic, graphic.pts.map(plane.to), options.metresPerPixel ?? 5);
  if (!shape) return { paths: [], labels: [], ...base };
  return {
    paths: shape.paths.map((p) => ({
      pts: p.d.map(plane.from),
      closed: p.closed === true,
      ...(p.fill ? { fill: p.fill } : {}),
      ...(p.dash ? { dash: true } : {}),
      ...(p.hair ? { hair: true } : {}),
    })),
    labels: shape.labels.map((l) => ({
      at: plane.from(l.at),
      text: l.text,
      ...(l.rot ? { rot: l.rot } : {}),
      ...(l.anchor ? { anchor: l.anchor } : {}),
    })),
    ...base,
  };
}

/** The positions along a range arc at its furthest range, for callers that only want the arc. */
export function sectorEdge(graphic: GraphicSubject): LonLat[] {
  const origin = graphic.pts[0];
  const sector = sectorOf(graphic.pts, graphic.props);
  return origin && sector ? sectorArc(origin, sector, sector.max) : [];
}

/**
 * For a graphic drawn as a point symbol: what to ask a symbol renderer for (its code, and its name
 * as the designation). Null for every other graphic.
 */
export function graphicSymbol(
  graphic: Pick<GraphicItem, 'type' | 'name' | 'props'>,
): { sidc: string; designation: string; higher: string } | null {
  const row = tacticalGraphic(graphic.type);
  if (row?.rule !== 'point') return null;
  const sidc = graphicSidc(graphic.type, graphic.props);
  return sidc ? { sidc, designation: row.named ? '' : graphic.name, higher: '' } : null;
}
