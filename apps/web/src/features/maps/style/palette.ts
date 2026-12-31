// The colours of Talcmap's topographic planning style. They are deliberately quiet: unit symbols
// are saturated blue, red, green and yellow, and control measures are black, so the map stays in
// pale greys, soft greens and blues and a muted brown for relief. The paper, wood, water, road
// and label colours are the Training Area's, so the two maps look like one family.

export const PALETTE = {
  /** The paper. */
  land: '#f7f8f7',
  /** Text halo: the paper colour. */
  halo: '#f7f8f7',
  /** Woods. */
  wood: '#dfebdc',
  /** Grass, meadow, scrub, parks. */
  grass: '#ecf2e8',
  /** Marsh and bog. */
  wetland: '#e4eeec',
  /** Sand and beach. */
  sand: '#f3f0e2',
  /** Bare rock and scree. */
  rock: '#ecebe8',
  /** Ice and permanent snow. */
  ice: '#f2f7fa',
  /** Built-up areas, before individual buildings show. */
  builtUp: '#eceae6',
  /** Industrial and commercial ground. */
  industrial: '#eae9ec',
  /** Military ground and danger areas: a faint red wash with a dashed edge. */
  military: '#c8372d',
  /** Buildings. */
  building: '#b9bbc3',
  /** Building outlines at close zoom. */
  buildingEdge: '#9fa3ad',
  /** Water. */
  water: '#d6e6f4',
  /** Water edges, rivers and streams. */
  waterLine: '#a9c8e6',
  /** Water names. */
  waterText: '#4f7fae',
  /** Contour lines. */
  contour: '#dccfbe',
  /** Index contours. */
  contourIndex: '#c6b196',
  /** Contour and peak heights. */
  contourText: '#9c8468',
  /** Peak symbols. */
  peak: '#8a7560',
  /** Hillshade shadow. */
  shade: '#59606c',
  /** Road casings. */
  roadCase: '#a0a3ac',
  /** Road fills. */
  road: '#ffffff',
  /** Motorway and trunk road fills: a shade warmer so the main routes read at a glance. */
  roadMajor: '#fbf4e4',
  /** Motorway and trunk road casings. */
  roadMajorCase: '#8f8a80',
  /** Roads as single lines, far out. */
  roadFar: '#b4b7bf',
  /** Tracks. */
  track: '#8f929b',
  /** Paths. */
  path: '#a2a5ad',
  /** Railways. */
  rail: '#6f727b',
  /** Runways and taxiways. */
  runway: '#d5d7dd',
  /** National and regional borders. */
  border: '#a79db8',
  /** City and town names. */
  label: '#34353b',
  /** Village, farm and road names. */
  labelMinor: '#55565c',
  /** Hill and locality names. */
  labelFaint: '#85868e',
} as const;
