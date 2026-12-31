// GeoJSON export of a board, for GIS tools. Positions are WGS84 `[lon, lat]`, as GeoJSON expects.

import { graphicLabel, graphicType } from '../doc/graphics.js';
import { findTalc, isItemVisible, phaseIndex, positionAt } from '../doc/ops.js';
import type { Board, GraphicItem, Item, Phase, SpanItem, UnitItem } from '../doc/types.js';
import { isGraphic, isInk, isSpanItem, isUnit } from '../doc/types.js';
import type { LonLat } from '../geo/types.js';
import { letterSidc, sidcToDescriptor } from '../symbols/descriptor.js';
import { unitTitle } from '../symbols/explain.js';
import {
  graphicPlanned,
  graphicSide,
  graphicSidc,
  tacticalGraphic,
} from '../tactical/catalogue.js';
import { generateGraphic } from '../tactical/generate.js';
import type { GeoJsonFeature, GeoJsonFeatureCollection, GeoJsonGeometry } from './geojson-types.js';
import { geoJsonRing } from './geojson-types.js';

/** Options for {@link boardToGeoJSON}. */
export interface GeoJsonExportOptions {
  /**
   * Id of one phase to export as a snapshot: each unit where it stands in that phase, and only the
   * graphics showing in it. When absent every phase is exported: each unit once per phase it is
   * on the board in, and each graphic once with its `from` and `until`. An id that names no phase
   * is treated as absent.
   */
  phase?: string;
  /** Leave out items on hidden talcs. Everything is exported by default. */
  visibleOnly?: boolean;
  /** Decimal places for coordinates. Defaults to 7 (about 11 mm). */
  places?: number;
  /**
   * What a graphic's geometry is. `control` (the default) gives the points the user placed: a
   * LineString, or a Polygon for area types. `drawn` gives the graphic as it is drawn: an arrow's
   * outline, a task's arcs and ticks, a range ring's circle, made by the same generators the
   * editor uses. The placed points are then in the `controlPoints` property and any text in
   * `labels`. Graphics the generators do not know are exported as `control` either way.
   */
  geometry?: 'control' | 'drawn';
  /**
   * For `drawn` geometry: ground metres in one screen pixel at the scale the export will be
   * looked at. Sets the size of marks that are screen-sized (arrowheads, wire crosses).
   * Defaults to 5.
   */
  metresPerPixel?: number;
}

/** A board exported as GeoJSON, with the board's details and phase list alongside the features. */
export interface BoardFeatureCollection extends GeoJsonFeatureCollection {
  /** Board details. */
  board: { id: string; title: string; sub: string; marking?: string; hHour?: string };
  /** The phases the features refer to, in order of play. */
  phases: { id: string; index: number; name: string; note: string; offsetMin?: number }[];
}

/**
 * Exports a board as a GeoJSON feature collection.
 *
 * - Units are Points with `sidc` (and `sidcLetter`, the 2525C code, for simple units), `title`,
 *   `designation`, `higher`, `note`, `talc`, and the `phase`, `phaseName` and `phaseIndex` the
 *   position is for.
 * - Graphics are LineStrings, or Polygons for area types, with `type`, `typeName`, `name`,
 *   `label`, `talc`, `from` and `until` (phase ids, or null when open-ended) and any `colour`.
 *   Catalogued graphics also carry `side`, `status` and their standard codes: `symbolSet` (25),
 *   `entity2525D`, `entity2525E` and `sidc` (the 20-digit APP-6D / 2525D code). With
 *   `geometry: 'drawn'` their geometry is the generated shape (a Polygon, a MultiLineString, or a
 *   Point for point symbols), with `controlPoints` and `labels` in the properties.
 * - Ink strokes are LineStrings and labels are Points with `text`.
 *
 * Every feature has `kind` and `id` (the item id) in its properties. Items of kinds this version
 * does not know are left out.
 */
export function boardToGeoJSON(
  board: Board,
  options: GeoJsonExportOptions = {},
): BoardFeatureCollection {
  const places = options.places ?? 7;
  const k = 10 ** places;
  const coord = (p: Readonly<LonLat>): number[] => [
    Math.round(p[0] * k) / k + 0,
    Math.round(p[1] * k) / k + 0,
  ];
  const snapshot =
    options.phase === undefined ? undefined : board.phases[phaseIndex(board, options.phase)];
  const phases: Phase[] = snapshot ? [snapshot] : board.phases;
  const talcName = (item: Item): string | null =>
    (typeof item.talc === 'string' ? findTalc(board, item.talc)?.name : undefined) ?? null;
  const shown = (item: Item): boolean =>
    !options.visibleOnly || (typeof item.talc === 'string' && !!findTalc(board, item.talc)?.on);

  const features: GeoJsonFeature[] = [];

  const unitFeatures = (unit: UnitItem): void => {
    const simple = sidcToDescriptor(unit.sidc);
    for (const phase of phases) {
      const at = positionAt(board, unit, phase.id);
      if (!at) continue;
      features.push({
        type: 'Feature',
        id: snapshot ? unit.id : `${unit.id}@${phase.id}`,
        geometry: { type: 'Point', coordinates: coord(at) },
        properties: {
          kind: 'unit',
          id: unit.id,
          sidc: unit.sidc,
          ...(simple ? { sidcLetter: letterSidc(simple) } : {}),
          title: unitTitle(unit.sidc),
          designation: unit.designation,
          higher: unit.higher,
          note: unit.note,
          ...(unit.mods ? { mods: unit.mods } : {}),
          talc: talcName(unit),
          phase: phase.id,
          phaseName: phase.name,
          phaseIndex: phaseIndex(board, phase.id),
        },
      });
    }
  };

  /** The standard codes of a catalogued graphic, and whose it is. */
  const codes = (graphic: GraphicItem): Record<string, unknown> => {
    const row = tacticalGraphic(graphic.type);
    if (!row) return {};
    const sidc = graphicSidc(graphic.type, graphic.props);
    return {
      side: graphicSide(graphic.props),
      status: graphicPlanned(graphic.props) ? 'planned' : 'present',
      ...(row.d ? { symbolSet: '25', entity2525D: row.d, entity2525E: row.e } : {}),
      ...(sidc ? { sidc } : {}),
    };
  };

  /** A graphic as it is drawn, or null when the generators do not know its type. */
  const drawnGeometry = (
    graphic: GraphicItem,
    control: number[][],
  ): { geometry: GeoJsonGeometry; properties: Record<string, unknown> } | null => {
    const made = generateGraphic(
      graphic,
      options.metresPerPixel === undefined ? {} : { metresPerPixel: options.metresPerPixel },
    );
    if (!made) return null;
    const lines = made.paths
      .filter((path) => path.pts.length >= 2)
      .map((path) => {
        const line = path.pts.map(coord);
        return path.closed ? [...line, line[0]!] : line;
      });
    const first = made.paths[0];
    let geometry: GeoJsonGeometry;
    if (!lines.length) {
      // A point symbol, or a shape too small to draw: its first placed point stands for it.
      geometry = { type: 'Point', coordinates: control[0]! };
    } else if (lines.length === 1 && first?.closed && first.pts.length >= 3) {
      geometry = { type: 'Polygon', coordinates: [geoJsonRing(first.pts.map(coord))] };
    } else geometry = { type: 'MultiLineString', coordinates: lines };
    return {
      geometry,
      properties: {
        controlPoints: control,
        ...(made.labels.length
          ? {
              labels: made.labels.map((label) => ({
                text: label.text,
                at: coord(label.at),
                ...(label.rot ? { rot: Math.round(label.rot * 10) / 10 } : {}),
              })),
            }
          : {}),
      },
    };
  };

  const spanFeature = (item: SpanItem): void => {
    if (snapshot && !isItemVisible(board, item, snapshot.id, { ignoreTalcs: true })) return;
    let geometry: GeoJsonGeometry;
    let properties: Record<string, unknown>;
    let extra: Record<string, unknown> = {};
    if (isGraphic(item) || isInk(item)) {
      const coords = item.pts.map(coord);
      if (coords.length === 0) return;
      const area = isGraphic(item) && graphicType(item.type)?.geometry === 'area';
      if (coords.length === 1) geometry = { type: 'Point', coordinates: coords[0]! };
      else if (area && coords.length >= 3) {
        geometry = { type: 'Polygon', coordinates: [geoJsonRing(coords)] };
      } else geometry = { type: 'LineString', coordinates: coords };
      if (isGraphic(item) && options.geometry === 'drawn') {
        const drawn = drawnGeometry(item, coords);
        if (drawn) {
          geometry = drawn.geometry;
          extra = drawn.properties;
        }
      }
      properties = isGraphic(item)
        ? {
            type: item.type,
            typeName: graphicType(item.type)?.name ?? item.type,
            name: item.name,
            label: graphicLabel(item),
            ...(item.style?.colour ? { colour: item.style.colour } : {}),
            ...(item.props ? { props: item.props } : {}),
            ...codes(item),
            ...extra,
          }
        : {
            ...(item.colour ? { colour: item.colour } : {}),
            ...(item.width === undefined ? {} : { width: item.width }),
          };
    } else {
      geometry = { type: 'Point', coordinates: coord(item.at) };
      properties = { text: item.text, ...(item.colour ? { colour: item.colour } : {}) };
    }
    features.push({
      type: 'Feature',
      id: item.id,
      geometry,
      properties: {
        kind: item.kind,
        id: item.id,
        ...properties,
        talc: talcName(item),
        from: item.from !== undefined && phaseIndex(board, item.from) >= 0 ? item.from : null,
        until: item.until !== undefined && phaseIndex(board, item.until) >= 0 ? item.until : null,
      },
    });
  };

  for (const item of board.items) {
    if (!shown(item)) continue;
    if (isUnit(item)) unitFeatures(item);
    else if (isSpanItem(item)) spanFeature(item);
  }

  return {
    type: 'FeatureCollection',
    name: snapshot ? `${board.title} · ${snapshot.name}` : board.title,
    board: {
      id: board.id,
      title: board.title,
      sub: board.sub,
      ...(board.marking ? { marking: board.marking.text } : {}),
      ...(board.hHour ? { hHour: board.hHour } : {}),
    },
    phases: phases.map((phase) => ({
      id: phase.id,
      index: phaseIndex(board, phase.id),
      name: phase.name,
      note: phase.note,
      ...(phase.offsetMin === undefined ? {} : { offsetMin: phase.offsetMin }),
    })),
    features,
  };
}
