// The Training Area as plain data for anything that draws it without MapLibre: its grid, its
// labels and a static SVG picture. Pure; shared with the Talc Pack viewer and the exporters.

import type { LonLat, TerrainLabelKind } from '@talcmap/core';
import {
  TRAINING_AREA,
  trainingAreaBounds,
  trainingAreaSvg,
  trainingAreaTerrain,
  trainingAreaToLonLat,
} from '@talcmap/core';
import type { BaseGrid, BaseLabel, SvgBase } from '../../overlay/index.js';

/** Label styles by kind: size, weight, colour, italic. The prototype's. */
export const LABEL_STYLES: Record<
  TerrainLabelKind,
  { size: number; weight: number; colour: string; italic?: boolean }
> = {
  town: { size: 13, weight: 600, colour: '#34353b' },
  farm: { size: 11, weight: 500, colour: '#55565c' },
  hill: { size: 11.5, weight: 500, colour: '#85868e', italic: true },
  spot: { size: 10, weight: 500, colour: '#85868e' },
  water: { size: 11.5, weight: 500, colour: '#4f7fae', italic: true },
};

/** Colour of the ground around the area. */
export const TRAINING_AREA_SURROUND = '#eceef1';

/** The 1 km grid with its two-figure edge numbers. */
export function trainingAreaGrid(): BaseGrid {
  const terrain = trainingAreaTerrain();
  return {
    colour: '#b9c8e2',
    width: 0.9,
    eastings: terrain.grid.eastings.map((line) => ({
      lon: trainingAreaToLonLat([line.at, 0])[0],
      label: line.label,
    })),
    northings: terrain.grid.northings.map((line) => ({
      lat: trainingAreaToLonLat([0, line.at])[1],
      label: line.label,
    })),
  };
}

/** Place names, hill names, spot heights and water names. */
export function trainingAreaLabels(): BaseLabel[] {
  return trainingAreaTerrain().labels.map((label) => {
    const style = LABEL_STYLES[label.kind];
    const at: LonLat = trainingAreaToLonLat([label.x, label.y]);
    const out: BaseLabel = { at, text: label.text, ...style };
    if (label.rot) out.rot = label.rot;
    if (label.kind === 'spot') out.dot = true;
    return out;
  });
}

let cached: SvgBase | undefined;

/** The whole Training Area as a static vector base: core's drawing, plus grid and labels. */
export function trainingAreaBase(): SvgBase {
  cached ??= {
    kind: 'svg',
    svg: trainingAreaSvg(),
    viewBox: [0, 0, TRAINING_AREA.width, TRAINING_AREA.height],
    bounds: trainingAreaBounds(),
    background: TRAINING_AREA_SURROUND,
    grid: trainingAreaGrid(),
    labels: trainingAreaLabels(),
  };
  return cached;
}
