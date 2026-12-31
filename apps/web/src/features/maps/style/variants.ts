import type { WorldBasemap } from '@talcmap/core';
import type { StyleSpecification } from 'maplibre-gl';
import { PALETTE } from './palette.js';

export const styles = [
  {
    key: 'world',
    label: 'Topographic',
    short: 'Topo',
    note: 'Roads, contours and shaded terrain.',
  },
  {
    key: 'streets',
    label: 'Streets',
    short: 'Streets',
    note: 'Roads and places without contours or hillshade.',
  },
  {
    key: 'greyscale',
    label: 'Greyscale',
    short: 'Grey',
    note: 'Muted background for coloured drawings.',
  },
  {
    key: 'relief',
    label: 'Relief',
    short: 'Relief',
    note: 'Stronger hillshade, contours and fewer labels.',
  },
] as const;
export function styleChoice(value: unknown) {
  return styles.find((s) => s.key === value) ?? styles[0];
}
export function worldStyle(key: (typeof styles)[number]['key']): WorldBasemap {
  return key === 'world' ? { kind: 'world' } : { kind: 'world', style: key };
}

// Colour stops also occur inside nested MapLibre expressions. Recolour the
// generated style only, leaving vector sources and board artwork untouched.
function grey(_key: string, value: unknown): unknown {
  if (typeof value !== 'string' || !/^#[a-f0-9]{6}$/i.test(value)) return value;
  const rgb = Number.parseInt(value.slice(1), 16);
  const luminance = 0.21 * (rgb >> 16) + 0.72 * ((rgb >> 8) & 255) + 0.07 * (rgb & 255);
  const shade = value === PALETTE.water ? 200 : Math.round(20 + 0.92 * luminance);
  return '#' + shade.toString(16).padStart(2, '0').repeat(3);
}
export function applyStyle(style: StyleSpecification, value: unknown): StyleSpecification {
  const choice = styleChoice(value);
  style.name = 'Talcmap ' + choice.label.toLowerCase();
  if (choice.key === 'streets') {
    style.layers = style.layers.filter(
      (l) => !['relief', 'contours', 'contours-index', 'contour-label', 'peak'].includes(l.id),
    );
  } else if (choice.key === 'greyscale') {
    style.layers = JSON.parse(JSON.stringify(style.layers, grey)) as StyleSpecification['layers'];
  } else if (choice.key === 'relief') {
    style.layers = style.layers.filter(
      (l) =>
        !/^(building|aeroway|airfield|rail|road-|tunnel|bridge-|station|place-(farm|small)|landuse-(industrial|built-up|green))/.test(
          l.id,
        ),
    );
    for (const l of style.layers) {
      if (l.type === 'hillshade')
        l.paint = {
          ...l.paint,
          'hillshade-exaggeration': 0.72,
          'hillshade-shadow-color': '#474e4c',
        };
      if (l.type === 'background') l.paint = { 'background-color': '#f7f3e3' };
      if (l.type === 'line' && (l.id === 'road' || l.id === 'bridge'))
        l.paint = { ...l.paint, 'line-opacity': 0.45, 'line-color': '#a39787' };
      if (l.type === 'line' && l.id === 'contours-index')
        l.paint = { ...l.paint, 'line-color': '#a48560' };
    }
  }
  return style;
}
