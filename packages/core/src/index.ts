// @talcmap/core: everything about a Talcmap board that does not need a screen.
// Pure TypeScript with no DOM, so it runs the same in the browser, in Node and in tests.
// See docs/ARCHITECTURE.md for the map of what is here.

export * from './geo/index.js';
export * from './doc/index.js';
export * from './symbols/index.js';
export * from './tactical/index.js';
export * from './tiles/index.js';
export type {
  GridFigures,
  RoadClass,
  TerrainContour,
  TerrainGridLine,
  TerrainLabel,
  TerrainLabelKind,
  TerrainPlace,
  TerrainRoad,
  TrainingAreaTerrain,
} from './basemaps/training-area.js';
export {
  TRAINING_AREA,
  buildTrainingArea,
  inTrainingArea,
  lonLatToTrainingArea,
  trainingAreaBounds,
  trainingAreaFromGridRef,
  trainingAreaGeoJSON,
  trainingAreaGridRef,
  trainingAreaGridRefXY,
  trainingAreaHeight,
  trainingAreaSvg,
  trainingAreaTerrain,
  trainingAreaToLonLat,
  trainingAreaXYFromGridRef,
} from './basemaps/training-area.js';
export type {
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  GeoJsonGeometry,
} from './export/geojson-types.js';
export { geoJsonRing } from './export/geojson-types.js';
export type { BoardFeatureCollection, GeoJsonExportOptions } from './export/geojson.js';
export { boardToGeoJSON } from './export/geojson.js';
