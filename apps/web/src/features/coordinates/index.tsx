import type { JSX } from 'preact';
import proj4 from 'proj4';
import type { LonLat } from '@talcmap/core';
import { registerBoardWidget } from '../../app/slots.js';
import { registerCoordinateFormatter } from '../../map/formatters.js';
import { basemap, projection } from '../../map/view.js';
import { registerSetting, setting } from '../../state/settings.js';
import { british, bng, mgrs } from './notation.js';

registerCoordinateFormatter(mgrs);
registerCoordinateFormatter(bng);
registerSetting({
  key: 'map.coordinates',
  label: 'Map coordinates',
  description: 'Search accepts all three formats. British grid positions are approximate.',
  default: 'mgrs',
  ui: {
    kind: 'choice',
    options: [
      { value: 'latlon', label: 'Lat, lon' },
      { value: 'mgrs', label: 'MGRS' },
      { value: 'bng', label: 'British grid' },
    ],
  },
});
registerSetting({
  key: 'map.grid',
  label: 'Kilometre grid',
  description: 'Zoom in to see grid lines. Uses the centre UTM zone or the British grid.',
  default: true,
  ui: { kind: 'toggle' },
});

/** Draw the projected grid, including convergence relative to true north. */
function Grid(): JSX.Element | null {
  const p = projection.value;
  if (
    !setting('map.grid').value ||
    !p ||
    basemap.value?.formatter !== 'latlon' ||
    p.perspectiveZoom ||
    p.metresPerPixel() > 120
  )
    return null;
  const os = setting('map.coordinates').value === 'bng' && bng.format(p.centre) !== 'Outside grid';
  const ref = (os ? bng : mgrs).format(p.centre);
  if (ref === 'Outside grid') return null;
  const zone = parseInt(ref, 10);
  const system = os
    ? british
    : proj4(
        'EPSG:4326',
        `+proj=utm +zone=${zone} ${p.centre[1] < 0 ? '+south' : ''} +datum=WGS84 +units=m`,
      );
  const step = p.metresPerPixel() > 18 ? 10000 : p.metresPerPixel() < 1.7 ? 100 : 1000;
  const [x, y] = system.forward<LonLat>([...p.centre]).map((v) => Math.round(v / step)) as LonLat;
  const radius = Math.min(
    60,
    Math.ceil((Math.hypot(p.width, p.height) * p.metresPerPixel()) / (1.8 * step)) + 1,
  );
  const xy = (a: number, b: number) => p.project(system.inverse<LonLat>([a * step, b * step]));
  const lines: JSX.Element[] = [];
  for (let i = -radius; i <= radius; i++) {
    for (const vertical of [true, false]) {
      const a = vertical ? xy(x + i, y - radius) : xy(x - radius, y + i);
      const b = vertical ? xy(x + i, y + radius) : xy(x + radius, y + i);
      const metres = ((vertical ? x : y) + i) * step;
      const value = String(((metres % 100000) + 100000) % 100000)
        .padStart(5, '0')
        .slice(0, step === 100 ? 3 : 2);
      const labelX = vertical ? a[0] + ((b[0] - a[0]) * (16 - a[1])) / (b[1] - a[1]) : 7;
      const labelY = vertical ? 16 : a[1] + ((b[1] - a[1]) * (7 - a[0])) / (b[0] - a[0]);
      lines.push(
        <g key={String(vertical) + i}>
          <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#234872" stroke-opacity=".45" />
          {(vertical
            ? labelX > 28 && labelX < p.width - 14
            : labelY > 28 && labelY < p.height - 10) && (
            <text
              x={vertical ? labelX : 4}
              text-anchor={vertical ? 'middle' : 'start'}
              y={labelY - 2}
              font-size="11"
              font-weight="600"
              fill="#234872"
              stroke="white"
              stroke-width="3"
              paint-order="stroke"
            >
              {value}
            </text>
          )}
        </g>,
      );
    }
  }
  return (
    <svg
      data-grid={step}
      aria-hidden="true"
      width={p.width}
      height={p.height}
      style="inset:0;position:absolute;pointer-events:none"
    >
      {lines}
    </svg>
  );
}
registerBoardWidget({ id: 'coordinates.grid', order: 2, Component: Grid });
