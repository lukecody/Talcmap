// Talcmap's topographic planning style, for vector tiles in the OpenMapTiles schema. It is part
// of the app, not fetched: relief shading and contours from elevation tiles, water, woods,
// built-up areas, roads cased by class, tracks and paths, railways, place names and peaks.
// Pure data: the tile addresses are passed in, so nothing here knows about the network.
//
// Layer order, bottom to top: paper, land cover, land use, relief shading, contours, water,
// airfields, tunnels, tracks and paths, roads, railways, bridges, borders, buildings, labels.

import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { PALETTE as C } from './palette.js';

/** What {@link topoStyle} needs to know. */
export interface TopoStyleOptions {
  /** Vector tile address (`{z}/{x}/{y}`), OpenMapTiles schema. */
  vectorTiles: string;
  /** Deepest vector zoom. */
  vectorMaxZoom: number;
  /** Elevation tile address, terrarium encoding. Leave out for a map with no relief. */
  demTiles?: string;
  /** Deepest elevation zoom. */
  demMaxZoom?: number;
  /** Pixels along one side of an elevation tile. */
  demTileSize?: number;
  /** Contour line tile address (vector, layer `contours` with `ele` and `level`). */
  contourTiles?: string;
  /** Sprite address for the icons. Leave out to draw no icons. */
  sprite?: string;
}

const OMT = 'basemap';
const DEM = 'dem';
const CONTOURS = 'contours';

// With no `glyphs` in the style, MapLibre draws text with local fonts and reads weight and style
// out of the font name. The second name is the family the app bundles.
const font = (weight: 500 | 600, italic = false): string[] => [
  `Geist ${weight >= 600 ? 'SemiBold' : 'Medium'}${italic ? ' Italic' : ''}`,
  'Geist',
];

const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const;
const BUTT = { 'line-cap': 'butt', 'line-join': 'round' } as const;

type Stops = [zoom: number, value: number | ExpressionSpecification][];

const grow = (stops: Stops, base = 1.45): ExpressionSpecification =>
  ['interpolate', ['exponential', base], ['zoom'], ...stops.flat()] as ExpressionSpecification;

const linear = (stops: Stops): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as ExpressionSpecification;

/** Road classes, least important first, with their widths in pixels at four zooms. */
const ROADS: [cls: string, z9: number, z12: number, z15: number, z18: number][] = [
  ['service', 0, 0, 1.6, 7],
  ['minor', 0, 0.7, 3.2, 12],
  ['tertiary', 0.4, 1.4, 4.4, 15],
  ['secondary', 0.6, 1.9, 5.2, 17],
  ['primary', 0.9, 2.4, 6, 19],
  ['trunk', 1.1, 2.8, 6.6, 20],
  ['motorway', 1.3, 3.1, 7.2, 22],
];
const ROAD_CLASSES = ROADS.map((r) => r[0]);
const MAJOR = ['motorway', 'trunk'];

const byClass = (column: 1 | 2 | 3 | 4, add = 0): ExpressionSpecification =>
  [
    'match',
    ['get', 'class'],
    ...ROADS.flatMap((r) => [r[0], r[column] + (r[column] > 0 ? add : 0)]),
    0,
  ] as unknown as ExpressionSpecification;

/** Road width by class and zoom; `add` widens it into a casing. */
const roadWidth = (add = 0): ExpressionSpecification =>
  grow(
    [
      [9, byClass(1, add * 0.6)],
      [12, byClass(2, add)],
      [15, byClass(3, add)],
      [18, byClass(4, add * 1.3)],
    ],
    1.3,
  );

/** Draws important roads over lesser ones where they cross. */
const ROAD_ORDER: ExpressionSpecification = [
  'match',
  ['get', 'class'],
  ...ROADS.flatMap((r, i) => [r[0], i]),
  0,
] as unknown as ExpressionSpecification;

const isLine: ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];
const cls = (...names: string[]): ExpressionSpecification =>
  names.length === 1
    ? ['==', ['get', 'class'], names[0]!]
    : (['in', ['get', 'class'], ['literal', names]] as ExpressionSpecification);
const brunnel = (kind: 'tunnel' | 'bridge'): ExpressionSpecification => [
  '==',
  ['get', 'brunnel'],
  kind,
];
const onGround: ExpressionSpecification = [
  '!',
  ['in', ['get', 'brunnel'], ['literal', ['tunnel', 'bridge']]],
];
const all = (...parts: ExpressionSpecification[]): FilterSpecification =>
  ['all', ...parts] as FilterSpecification;

function landLayers(): LayerSpecification[] {
  const cover = (
    id: string,
    classes: string[],
    colour: string,
    opacity: number | ExpressionSpecification = 1,
  ): LayerSpecification => ({
    id: `landcover-${id}`,
    type: 'fill',
    source: OMT,
    'source-layer': 'landcover',
    filter: cls(...classes),
    paint: { 'fill-color': colour, 'fill-opacity': opacity, 'fill-antialias': false },
  });
  const use = (
    id: string,
    classes: string[],
    colour: string,
    opacity: number | ExpressionSpecification = 1,
  ): LayerSpecification => ({
    id: `landuse-${id}`,
    type: 'fill',
    source: OMT,
    'source-layer': 'landuse',
    filter: cls(...classes),
    paint: { 'fill-color': colour, 'fill-opacity': opacity, 'fill-antialias': false },
  });
  return [
    { id: 'land', type: 'background', paint: { 'background-color': C.land } },
    cover(
      'grass',
      ['grass'],
      C.grass,
      linear([
        [8, 0.5],
        [12, 0.9],
      ]),
    ),
    cover('sand', ['sand'], C.sand),
    cover('rock', ['rock'], C.rock),
    cover('ice', ['ice'], C.ice),
    cover('wetland', ['wetland'], C.wetland),
    // Built-up ground gives towns a shape far out, and fades as buildings take over.
    use(
      'built-up',
      ['residential', 'suburb', 'neighbourhood'],
      C.builtUp,
      linear([
        [8, 1],
        [13, 1],
        [15.5, 0.35],
      ]),
    ),
    use(
      'industrial',
      ['industrial', 'commercial', 'retail', 'railway', 'quarry', 'garages'],
      C.industrial,
      linear([
        [9, 1],
        [13, 1],
        [15.5, 0.5],
      ]),
    ),
    use('green', ['cemetery', 'pitch', 'playground', 'stadium', 'track'], C.grass, 0.9),
    {
      id: 'park',
      type: 'fill',
      source: OMT,
      'source-layer': 'park',
      paint: {
        'fill-color': C.grass,
        'fill-opacity': linear([
          [6, 0.5],
          [11, 0.25],
          [13, 0],
        ]),
      },
    },
    cover(
      'wood',
      ['wood'],
      C.wood,
      linear([
        [5, 0.6],
        [9, 0.85],
        [12, 1],
      ]),
    ),
    {
      id: 'landuse-military',
      type: 'fill',
      source: OMT,
      'source-layer': 'landuse',
      filter: cls('military'),
      paint: { 'fill-color': C.military, 'fill-opacity': 0.045 },
    },
    {
      id: 'landuse-military-edge',
      type: 'line',
      source: OMT,
      'source-layer': 'landuse',
      filter: cls('military'),
      minzoom: 10,
      paint: {
        'line-color': C.military,
        'line-opacity': 0.35,
        'line-width': 1,
        'line-dasharray': [5, 3],
      },
    },
  ];
}

function reliefLayers(options: TopoStyleOptions): LayerSpecification[] {
  const out: LayerSpecification[] = [];
  if (options.demTiles) {
    out.push({
      id: 'relief',
      type: 'hillshade',
      source: DEM,
      paint: {
        'hillshade-method': 'igor',
        'hillshade-illumination-direction': 315,
        'hillshade-illumination-anchor': 'map',
        'hillshade-exaggeration': linear([
          [5, 0.42],
          [10, 0.34],
          [14, 0.26],
          [17, 0.2],
        ]),
        'hillshade-shadow-color': C.shade,
        'hillshade-highlight-color': '#ffffff',
        'hillshade-accent-color': C.shade,
      },
    });
  }
  if (options.contourTiles) {
    out.push(
      {
        id: 'contours',
        type: 'line',
        source: CONTOURS,
        'source-layer': 'contours',
        filter: ['!=', ['get', 'level'], 1],
        minzoom: 10,
        layout: ROUND,
        paint: {
          'line-color': C.contour,
          'line-width': linear([
            [10, 0.4],
            [13, 0.7],
            [16, 0.9],
          ]),
          'line-opacity': linear([
            [10, 0.6],
            [12, 1],
          ]),
        },
      },
      {
        id: 'contours-index',
        type: 'line',
        source: CONTOURS,
        'source-layer': 'contours',
        filter: ['==', ['get', 'level'], 1],
        minzoom: 8,
        layout: ROUND,
        paint: {
          'line-color': C.contourIndex,
          'line-width': linear([
            [8, 0.5],
            [11, 0.9],
            [14, 1.3],
            [17, 1.6],
          ]),
        },
      },
    );
  }
  return out;
}

function waterLayers(): LayerSpecification[] {
  const stream = (
    id: string,
    classes: string[],
    minzoom: number,
    width: ExpressionSpecification,
  ): LayerSpecification[] => [
    {
      id: `waterway-${id}`,
      type: 'line',
      source: OMT,
      'source-layer': 'waterway',
      filter: all(
        cls(...classes),
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['!=', ['get', 'intermittent'], 1],
      ),
      minzoom,
      layout: ROUND,
      paint: { 'line-color': C.waterLine, 'line-width': width },
    },
    {
      id: `waterway-${id}-intermittent`,
      type: 'line',
      source: OMT,
      'source-layer': 'waterway',
      filter: all(
        cls(...classes),
        ['!=', ['get', 'brunnel'], 'tunnel'],
        ['==', ['get', 'intermittent'], 1],
      ),
      minzoom,
      paint: { 'line-color': C.waterLine, 'line-width': width, 'line-dasharray': [3, 2] },
    },
  ];
  return [
    ...stream(
      'small',
      ['stream', 'drain', 'ditch'],
      12,
      grow([
        [12, 0.6],
        [15, 1.4],
        [18, 3],
      ]),
    ),
    ...stream(
      'canal',
      ['canal'],
      10,
      grow([
        [10, 0.8],
        [14, 2.2],
        [18, 8],
      ]),
    ),
    ...stream(
      'river',
      ['river'],
      7,
      grow([
        [7, 0.7],
        [11, 1.6],
        [14, 3.4],
        [18, 10],
      ]),
    ),
    {
      id: 'water',
      type: 'fill',
      source: OMT,
      'source-layer': 'water',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'fill-color': C.water },
    },
    {
      id: 'water-edge',
      type: 'line',
      source: OMT,
      'source-layer': 'water',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      minzoom: 9,
      paint: {
        'line-color': C.waterLine,
        'line-width': linear([
          [9, 0.4],
          [13, 1],
        ]),
      },
    },
  ];
}

function airfieldLayers(): LayerSpecification[] {
  return [
    {
      id: 'aeroway-area',
      type: 'fill',
      source: OMT,
      'source-layer': 'aeroway',
      filter: ['==', ['geometry-type'], 'Polygon'],
      minzoom: 11,
      paint: { 'fill-color': C.runway, 'fill-opacity': 0.7 },
    },
    {
      id: 'aeroway-taxiway',
      type: 'line',
      source: OMT,
      'source-layer': 'aeroway',
      filter: all(isLine, cls('taxiway')),
      minzoom: 12,
      paint: {
        'line-color': C.runway,
        'line-width': grow([
          [12, 1],
          [15, 4],
          [18, 14],
        ]),
      },
    },
    {
      id: 'aeroway-runway',
      type: 'line',
      source: OMT,
      'source-layer': 'aeroway',
      filter: all(isLine, cls('runway')),
      minzoom: 10,
      paint: {
        'line-color': C.runway,
        'line-width': grow([
          [10, 1.5],
          [13, 6],
          [16, 24],
          [18, 60],
        ]),
      },
    },
  ];
}

function roadLayers(): LayerSpecification[] {
  const T = 'transportation';
  const roads = cls(...ROAD_CLASSES);
  const fill: ExpressionSpecification = [
    'case',
    ['in', ['get', 'class'], ['literal', MAJOR]],
    C.roadMajor,
    C.road,
  ];
  const casing: ExpressionSpecification = [
    'case',
    ['in', ['get', 'class'], ['literal', MAJOR]],
    C.roadMajorCase,
    C.roadCase,
  ];
  // Far out a road is one grey line; from zoom 10 the casing fades in and the fill turns pale.
  const fillFar: ExpressionSpecification = [
    'interpolate',
    ['linear'],
    ['zoom'],
    9.5,
    C.roadFar,
    11,
    fill,
  ] as ExpressionSpecification;
  const caseIn = linear([
    [9.5, 0],
    [11, 1],
  ]);
  const pathWidth = grow([
    [13, 0.7],
    [16, 1.3],
    [19, 2.6],
  ]);
  const trackWidth = grow([
    [12, 0.8],
    [15, 1.4],
    [19, 3.4],
  ]);
  const railWidth = grow([
    [8, 0.6],
    [12, 1.1],
    [15, 1.8],
    [19, 3.6],
  ]);
  const mainRail: ExpressionSpecification = ['!', ['has', 'service']];
  return [
    // Tunnels: pale, with a dashed edge.
    {
      id: 'tunnel-case',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, roads, brunnel('tunnel')),
      minzoom: 11,
      layout: { ...BUTT, 'line-sort-key': ROAD_ORDER },
      paint: {
        'line-color': C.roadCase,
        'line-width': roadWidth(1.6),
        'line-dasharray': [1.2, 1],
        'line-opacity': 0.7,
      },
    },
    {
      id: 'tunnel',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, roads, brunnel('tunnel')),
      minzoom: 11,
      layout: { ...BUTT, 'line-sort-key': ROAD_ORDER },
      paint: { 'line-color': C.land, 'line-width': roadWidth() },
    },
    {
      id: 'rail-tunnel',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, cls('rail'), brunnel('tunnel')),
      minzoom: 11,
      paint: {
        'line-color': C.rail,
        'line-width': railWidth,
        'line-dasharray': [3, 2],
        'line-opacity': 0.5,
      },
    },
    // Tracks and paths: dashed lines, as on a paper map.
    {
      id: 'path',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, cls('path'), ['!=', ['get', 'brunnel'], 'tunnel']),
      minzoom: 13,
      paint: { 'line-color': C.path, 'line-width': pathWidth, 'line-dasharray': [2.4, 1.8] },
    },
    {
      id: 'track',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, cls('track'), ['!=', ['get', 'brunnel'], 'tunnel']),
      minzoom: 12,
      paint: { 'line-color': C.track, 'line-width': trackWidth, 'line-dasharray': [4.2, 2.4] },
    },
    // Roads on the ground: every casing first, then every fill, so junctions join cleanly.
    {
      id: 'road-case',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, roads, onGround),
      minzoom: 9.5,
      layout: { ...ROUND, 'line-sort-key': ROAD_ORDER },
      paint: { 'line-color': casing, 'line-width': roadWidth(1.5), 'line-opacity': caseIn },
    },
    {
      id: 'road',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, roads, onGround),
      minzoom: 5,
      layout: { ...ROUND, 'line-sort-key': ROAD_ORDER },
      paint: { 'line-color': fillFar, 'line-width': roadWidth() },
    },
    // Railways: a dark line with sleepers.
    {
      id: 'rail-siding',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, cls('rail'), ['has', 'service'], ['!=', ['get', 'brunnel'], 'tunnel']),
      minzoom: 13,
      paint: {
        'line-color': C.rail,
        'line-width': grow([
          [13, 0.6],
          [16, 1],
          [19, 2],
        ]),
        'line-opacity': 0.75,
      },
    },
    {
      id: 'rail',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, cls('rail'), mainRail, ['!=', ['get', 'brunnel'], 'tunnel']),
      minzoom: 8,
      paint: { 'line-color': C.rail, 'line-width': railWidth },
    },
    {
      id: 'rail-sleepers',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, cls('rail'), mainRail, ['!=', ['get', 'brunnel'], 'tunnel']),
      minzoom: 12,
      paint: {
        'line-color': C.rail,
        'line-width': grow([
          [12, 3.4],
          [15, 5.5],
          [19, 10],
        ]),
        'line-dasharray': [0.22, 1.9],
      },
    },
    {
      id: 'ferry',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, cls('ferry')),
      minzoom: 9,
      paint: {
        'line-color': C.waterText,
        'line-width': 1,
        'line-dasharray': [4, 3],
        'line-opacity': 0.7,
      },
    },
    // Bridges, over everything on the ground.
    {
      id: 'bridge-case',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, roads, brunnel('bridge')),
      minzoom: 10,
      layout: { ...BUTT, 'line-sort-key': ROAD_ORDER },
      paint: { 'line-color': C.rail, 'line-width': roadWidth(2), 'line-opacity': caseIn },
    },
    {
      id: 'bridge',
      type: 'line',
      source: OMT,
      'source-layer': T,
      filter: all(isLine, roads, brunnel('bridge')),
      minzoom: 5,
      layout: { ...ROUND, 'line-sort-key': ROAD_ORDER },
      paint: { 'line-color': fillFar, 'line-width': roadWidth() },
    },
  ];
}

function borderLayers(): LayerSpecification[] {
  return [
    {
      id: 'border-region',
      type: 'line',
      source: OMT,
      'source-layer': 'boundary',
      filter: all(
        ['in', ['get', 'admin_level'], ['literal', [3, 4]]],
        ['!=', ['get', 'maritime'], 1],
      ),
      minzoom: 4,
      maxzoom: 12,
      paint: {
        'line-color': C.border,
        'line-width': linear([
          [4, 0.5],
          [10, 1],
        ]),
        'line-dasharray': [4, 3],
        'line-opacity': 0.7,
      },
    },
    {
      id: 'border-country',
      type: 'line',
      source: OMT,
      'source-layer': 'boundary',
      filter: all(['<=', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]),
      paint: {
        'line-color': C.border,
        'line-width': linear([
          [1, 0.6],
          [6, 1.2],
          [12, 2],
        ]),
        'line-dasharray': [6, 2, 1.5, 2],
      },
    },
  ];
}

function buildingLayers(): LayerSpecification[] {
  return [
    {
      id: 'building',
      type: 'fill',
      source: OMT,
      'source-layer': 'building',
      minzoom: 13,
      paint: {
        'fill-color': C.building,
        'fill-opacity': linear([
          [13, 0.55],
          [15, 0.9],
        ]),
        'fill-antialias': true,
        'fill-outline-color': C.buildingEdge,
      },
    },
  ];
}

function labelLayers(options: TopoStyleOptions): LayerSpecification[] {
  const halo = { 'text-halo-color': C.halo, 'text-halo-width': 1.5 } as const;
  const icons = !!options.sprite;
  const place = (
    id: string,
    classes: string[],
    minzoom: number,
    maxzoom: number,
    weight: 500 | 600,
    size: ExpressionSpecification,
    colour: string,
    extra: Record<string, unknown> = {},
  ): LayerSpecification => ({
    id: `place-${id}`,
    type: 'symbol',
    source: OMT,
    'source-layer': 'place',
    filter: cls(...classes),
    minzoom,
    maxzoom,
    layout: {
      'text-field': NAME,
      'text-font': font(weight),
      'text-size': size,
      'text-max-width': 7.5,
      'text-letter-spacing': 0,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 20],
      'text-padding': 4,
      ...extra,
    },
    paint: { 'text-color': colour, ...halo },
  });
  const out: LayerSpecification[] = [];
  if (options.contourTiles) {
    out.push({
      id: 'contour-label',
      type: 'symbol',
      source: CONTOURS,
      'source-layer': 'contours',
      filter: ['==', ['get', 'level'], 1],
      minzoom: 11,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 380,
        'text-field': ['to-string', ['get', 'ele']],
        'text-font': font(500),
        'text-size': linear([
          [11, 9],
          [15, 10.5],
        ]),
        'text-max-angle': 28,
        'text-padding': 6,
        'text-letter-spacing': 0.02,
      },
      paint: { 'text-color': C.contourText, 'text-halo-color': C.halo, 'text-halo-width': 1.4 },
    });
  }
  out.push(
    {
      id: 'waterway-name',
      type: 'symbol',
      source: OMT,
      'source-layer': 'waterway',
      filter: ['has', 'name'],
      minzoom: 12,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 420,
        'text-field': NAME,
        'text-font': font(500, true),
        'text-size': linear([
          [12, 10],
          [16, 12],
        ]),
        'text-letter-spacing': 0.04,
        'text-max-angle': 30,
      },
      paint: { 'text-color': C.waterText, ...halo },
    },
    {
      id: 'water-name-line',
      type: 'symbol',
      source: OMT,
      'source-layer': 'water_name',
      filter: isLine,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 500,
        'text-field': NAME,
        'text-font': font(500, true),
        'text-size': 12,
        'text-letter-spacing': 0.06,
      },
      paint: { 'text-color': C.waterText, ...halo },
    },
    {
      id: 'water-name',
      type: 'symbol',
      source: OMT,
      'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': NAME,
        'text-font': font(500, true),
        'text-size': linear([
          [3, 11],
          [12, 11.5],
          [16, 13],
        ]),
        'text-max-width': 6,
        'text-letter-spacing': 0.04,
      },
      paint: { 'text-color': C.waterText, ...halo },
    },
    {
      id: 'road-name',
      type: 'symbol',
      source: OMT,
      'source-layer': 'transportation_name',
      filter: all(cls(...ROAD_CLASSES, 'track', 'path'), ['has', 'name']),
      minzoom: 14.5,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 360,
        'text-field': NAME,
        'text-font': font(500),
        'text-size': linear([
          [14.5, 9.5],
          [18, 12],
        ]),
        'text-max-angle': 30,
        'text-padding': 3,
      },
      paint: { 'text-color': C.labelFaint, 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 },
    },
    {
      id: 'road-number',
      type: 'symbol',
      source: OMT,
      'source-layer': 'transportation_name',
      filter: all(
        cls('motorway', 'trunk', 'primary', 'secondary'),
        ['has', 'ref'],
        ['<=', ['get', 'ref_length'], 6],
      ),
      minzoom: 10,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 520,
        'text-field': ['get', 'ref'],
        'text-font': font(600),
        'text-size': linear([
          [10, 9.5],
          [15, 11],
        ]),
        'text-rotation-alignment': 'viewport',
        'text-pitch-alignment': 'viewport',
        'text-padding': 8,
        'text-letter-spacing': 0.02,
      },
      paint: { 'text-color': C.labelMinor, 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
    },
  );
  if (icons) {
    out.push({
      id: 'station',
      type: 'symbol',
      source: OMT,
      'source-layer': 'poi',
      filter: all(cls('railway'), ['==', ['get', 'subclass'], 'station']),
      minzoom: 12,
      layout: {
        'icon-image': 'station',
        'icon-allow-overlap': true,
        'text-field': NAME,
        'text-font': font(500),
        'text-size': 10.5,
        'text-anchor': 'top',
        'text-offset': [0, 0.6],
        'text-optional': true,
        'text-max-width': 7,
      },
      paint: { 'text-color': C.labelMinor, ...halo },
    });
    out.push({
      id: 'airfield',
      type: 'symbol',
      source: OMT,
      'source-layer': 'aerodrome_label',
      minzoom: 9,
      layout: {
        'icon-image': 'airfield',
        'text-field': NAME,
        'text-font': font(500),
        'text-size': 11,
        'text-anchor': 'top',
        'text-offset': [0, 0.7],
        'text-optional': true,
        'text-max-width': 8,
      },
      paint: { 'text-color': C.labelMinor, ...halo },
    });
  }
  out.push({
    id: 'peak',
    type: 'symbol',
    source: OMT,
    'source-layer': 'mountain_peak',
    filter: [
      'any',
      ['>=', ['zoom'], 12],
      ['<=', ['coalesce', ['get', 'rank'], 9], 2],
    ] as FilterSpecification,
    minzoom: 9,
    layout: {
      ...(icons
        ? {
            'icon-image': 'peak',
            'icon-size': linear([
              [9, 0.8],
              [13, 1],
            ]),
          }
        : {}),
      'text-field': [
        'format',
        NAME,
        { 'text-font': ['literal', font(500, true)] },
        '\n',
        {},
        ['case', ['has', 'ele'], ['to-string', ['get', 'ele']], ''],
        { 'font-scale': 0.92, 'text-color': C.contourText },
      ],
      'text-font': font(500),
      'text-size': linear([
        [9, 10],
        [14, 11.5],
      ]),
      'text-anchor': 'top',
      'text-offset': [0, 0.55],
      'text-max-width': 7,
      'text-optional': true,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 9],
      'text-line-height': 1.15,
    },
    paint: { 'text-color': C.labelFaint, ...halo },
  });
  out.push(
    place(
      'farm',
      ['isolated_dwelling'],
      14,
      24,
      500,
      linear([
        [14, 10],
        [17, 11.5],
      ]),
      C.labelMinor,
    ),
    place(
      'small',
      ['hamlet', 'suburb', 'quarter', 'neighbourhood', 'island', 'islet'],
      12,
      24,
      500,
      linear([
        [12, 10.5],
        [16, 12.5],
      ]),
      C.labelMinor,
    ),
    place(
      'village',
      ['village'],
      10,
      24,
      500,
      linear([
        [10, 10.5],
        [13, 12],
        [16, 14],
      ]),
      C.label,
    ),
    place(
      'town',
      ['town'],
      7,
      24,
      600,
      linear([
        [7, 10.5],
        [11, 13],
        [15, 16],
      ]),
      C.label,
    ),
    place(
      'city',
      ['city'],
      4,
      15,
      600,
      linear([
        [4, 11],
        [8, 14],
        [12, 18],
      ]),
      C.label,
    ),
    place(
      'region',
      ['state', 'province'],
      4,
      8,
      500,
      linear([
        [4, 10],
        [7, 12],
      ]),
      C.labelFaint,
      {
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.12,
      },
    ),
    place(
      'country',
      ['country'],
      1,
      7,
      600,
      linear([
        [1, 10],
        [4, 13],
        [6, 16],
      ]),
      C.labelMinor,
      {
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
      },
    ),
  );
  return out;
}

/** The style: sources, then every layer bottom to top. */
export function topoStyle(options: TopoStyleOptions): StyleSpecification {
  const sources: StyleSpecification['sources'] = {
    [OMT]: {
      type: 'vector',
      tiles: [options.vectorTiles],
      minzoom: 0,
      maxzoom: options.vectorMaxZoom,
      // A tile no pack holds is drawn from the nearest shallower one that exists.
      sparse: true,
    },
  };
  if (options.demTiles) {
    sources[DEM] = {
      type: 'raster-dem',
      tiles: [options.demTiles],
      tileSize: options.demTileSize ?? 512,
      maxzoom: options.demMaxZoom ?? 12,
      encoding: 'terrarium',
    };
  }
  if (options.contourTiles) {
    sources[CONTOURS] = {
      type: 'vector',
      tiles: [options.contourTiles],
      minzoom: 8,
      maxzoom: 15,
    };
  }
  const style: StyleSpecification = {
    version: 8,
    name: 'Talcmap topographic',
    sources,
    layers: [
      ...landLayers(),
      ...reliefLayers(options),
      ...waterLayers(),
      ...airfieldLayers(),
      ...roadLayers(),
      ...borderLayers(),
      ...buildingLayers(),
      ...labelLayers(options),
    ],
  };
  if (options.sprite) style.sprite = options.sprite;
  return style;
}
