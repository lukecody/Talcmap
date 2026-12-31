// Styles for maps brought in as PMTiles files that are not in the OpenMapTiles schema: the
// Protomaps basemap (drawn with Protomaps' own layers), raster pictures, and vector tiles in a
// schema the app does not know, which are drawn plainly so they can at least be seen.

import { layers, namedFlavor } from '@protomaps/basemaps';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { BasemapLayer } from '../packs/types.js';
import { PALETTE } from './palette.js';

const SOURCE = 'pack';

/** The Protomaps light basemap over one archive, with text in the app's font and no icons. */
export function protomapsStyle(tiles: string, layer: BasemapLayer): StyleSpecification {
  const drawn = layers(SOURCE, namedFlavor('light'), { lang: 'en' }).map((l) => {
    if (l.type !== 'symbol' || !l.layout) return l;
    // No sprite and no glyph server: text is drawn with the bundled font, icons are left out.
    const { 'icon-image': _icon, ...layout } = l.layout;
    const italic = JSON.stringify(layout['text-font'] ?? '').includes('Italic');
    return {
      ...l,
      layout: {
        ...layout,
        'text-font': [`Geist Medium${italic ? ' Italic' : ''}`, 'Geist'],
      },
    };
  });
  return {
    version: 8,
    name: 'Protomaps',
    sources: {
      [SOURCE]: {
        type: 'vector',
        tiles: [tiles],
        minzoom: layer.minZoom,
        maxzoom: layer.maxZoom,
      },
    },
    layers: drawn,
  };
}

/** A raster picture map over one archive. */
export function rasterStyle(
  tiles: string,
  layer: BasemapLayer,
  tileSize = 256,
): StyleSpecification {
  return {
    version: 8,
    name: 'Imported map',
    sources: {
      [SOURCE]: {
        type: 'raster',
        tiles: [tiles],
        tileSize,
        minzoom: layer.minZoom,
        maxzoom: layer.maxZoom,
      },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': PALETTE.land } },
      { id: 'picture', type: 'raster', source: SOURCE, paint: { 'raster-fade-duration': 0 } },
    ],
  };
}

/** Every layer of an unknown vector tile set as thin lines, pale fills and dots. */
export function plainStyle(
  tiles: string,
  layer: BasemapLayer,
  layerIds: readonly string[],
): StyleSpecification {
  const drawn: LayerSpecification[] = [
    { id: 'land', type: 'background', paint: { 'background-color': PALETTE.land } },
  ];
  for (const id of layerIds) {
    drawn.push({
      id: `${id}-fill`,
      type: 'fill',
      source: SOURCE,
      'source-layer': id,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': PALETTE.roadCase, 'fill-opacity': 0.12 },
    });
  }
  for (const id of layerIds) {
    drawn.push({
      id: `${id}-line`,
      type: 'line',
      source: SOURCE,
      'source-layer': id,
      filter: ['!=', ['geometry-type'], 'Point'],
      paint: { 'line-color': PALETTE.track, 'line-width': 0.8 },
    });
  }
  for (const id of layerIds) {
    drawn.push({
      id: `${id}-point`,
      type: 'circle',
      source: SOURCE,
      'source-layer': id,
      filter: ['==', ['geometry-type'], 'Point'],
      minzoom: 10,
      paint: { 'circle-radius': 1.8, 'circle-color': PALETTE.labelFaint },
    });
  }
  return {
    version: 8,
    name: 'Imported map',
    sources: {
      [SOURCE]: {
        type: 'vector',
        tiles: [tiles],
        minzoom: layer.minZoom,
        maxzoom: layer.maxZoom,
      },
    },
    layers: drawn,
  };
}
