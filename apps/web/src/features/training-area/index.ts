// The Training Area basemap: core's invented ground as a MapLibre style, drawn from GeoJSON so it
// is crisp at every zoom, with its grid, place search and a static picture for exports.

import {
  TRAINING_AREA,
  trainingAreaBounds,
  trainingAreaElevation,
  trainingAreaGeoJSON,
  trainingAreaGridRefXY,
  trainingAreaTerrain,
  trainingAreaToLonLat,
  zoomForMetresPerPixel,
} from '@talcmap/core';
import type {
  FilterSpecification,
  GeoJSONSourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { registerBasemapProvider } from '../../map/basemaps.js';
import type { BasemapInstance } from '../../map/basemaps.js';
import {
  trainingAreaLabels,
  TRAINING_AREA_SURROUND,
  trainingAreaBase,
  trainingAreaGrid,
} from './base.js';
import './formatter.js';

const SOURCE = 'training-area';

const layerOf = (name: string): ['==', ['get', string], string] => ['==', ['get', 'layer'], name];
const road = (cls: string): FilterSpecification => [
  'all',
  layerOf('road'),
  ['==', ['get', 'class'], cls],
];
const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const;

function style(): StyleSpecification {
  return {
    version: 8,
    name: TRAINING_AREA.name,
    sources: {
      [SOURCE]: {
        type: 'geojson',
        data: trainingAreaGeoJSON() as unknown as GeoJSONSourceSpecification['data'],
        maxzoom: 17,
        tolerance: 0.2,
        buffer: 64,
      },
    },
    layers: [
      { id: 'surround', type: 'background', paint: { 'background-color': TRAINING_AREA_SURROUND } },
      {
        id: 'area',
        type: 'fill',
        source: SOURCE,
        filter: layerOf('area'),
        paint: { 'fill-color': '#f7f8f7', 'fill-antialias': false },
      },
      {
        id: 'woods',
        type: 'fill',
        source: SOURCE,
        filter: layerOf('wood'),
        paint: { 'fill-color': '#e2ede0' },
      },
      {
        id: 'contours',
        type: 'line',
        source: SOURCE,
        filter: ['all', layerOf('contour'), ['!', ['get', 'index']]],
        paint: {
          'line-color': '#d9dbe0',
          'line-width': 0.8,
        },
      },
      {
        id: 'contours-index',
        type: 'line',
        source: SOURCE,
        filter: ['all', layerOf('contour'), ['get', 'index']],
        paint: { 'line-color': '#c4c7ce', 'line-width': 1.2 },
      },
      {
        id: 'pond',
        type: 'fill',
        source: SOURCE,
        filter: layerOf('water'),
        paint: { 'fill-color': '#d6e6f4' },
      },
      {
        id: 'pond-edge',
        type: 'line',
        source: SOURCE,
        filter: layerOf('water'),
        paint: { 'line-color': '#a9c8e6', 'line-width': 1 },
      },
      {
        id: 'river',
        type: 'line',
        source: SOURCE,
        filter: layerOf('river'),
        layout: ROUND,
        paint: { 'line-color': '#a9c8e6', 'line-width': 3.4 },
      },
      {
        id: 'tracks',
        type: 'line',
        source: SOURCE,
        filter: road('track'),
        paint: { 'line-color': '#a7aab2', 'line-width': 1.2, 'line-dasharray': [4.2, 3.3] },
      },
      {
        id: 'minor-case',
        type: 'line',
        source: SOURCE,
        filter: road('minor'),
        layout: ROUND,
        paint: { 'line-color': '#a0a3ac', 'line-width': 3.2 },
      },
      {
        id: 'minor',
        type: 'line',
        source: SOURCE,
        filter: road('minor'),
        layout: ROUND,
        paint: { 'line-color': '#ffffff', 'line-width': 1.8 },
      },
      {
        id: 'main-case',
        type: 'line',
        source: SOURCE,
        filter: road('main'),
        layout: ROUND,
        paint: { 'line-color': '#a0a3ac', 'line-width': 4.6 },
      },
      {
        id: 'main',
        type: 'line',
        source: SOURCE,
        filter: road('main'),
        layout: ROUND,
        paint: { 'line-color': '#ffffff', 'line-width': 2.8 },
      },
      {
        id: 'buildings',
        type: 'fill',
        source: SOURCE,
        filter: layerOf('building'),
        paint: { 'fill-color': '#9fa3ad' },
      },
      {
        id: 'grid',
        type: 'line',
        source: SOURCE,
        filter: layerOf('grid'),
        paint: { 'line-color': '#b9c8e2', 'line-width': 0.9 },
      },
    ],
  };
}

function open(): BasemapInstance {
  const terrain = trainingAreaTerrain();
  return {
    name: TRAINING_AREA.name,
    style: style(),
    bounds: trainingAreaBounds(),
    // Half a metre to the pixel, as close as the prototype went.
    maxZoom: zoomForMetresPerPixel(0, 0.5),
    attribution: '',
    formatter: 'training-area',
    grid: trainingAreaGrid(),
    labels: trainingAreaLabels(),
    elevation: trainingAreaElevation(),
    search(query) {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      return terrain.places
        .filter((place) => place.name.toLowerCase().includes(q))
        .map((place) => ({
          name: place.name,
          detail: `Place · ${trainingAreaGridRefXY(place.x, place.y, 6)}`,
          at: trainingAreaToLonLat([place.x, place.y]),
          zoom: zoomForMetresPerPixel(0, 2.6),
        }));
    },
    snapshot: () => trainingAreaBase(),
  };
}

registerBasemapProvider({ kind: 'training-area', name: TRAINING_AREA.name, open });
