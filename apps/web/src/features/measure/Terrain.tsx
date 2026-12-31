import { ProfileChart } from './ProfileChart.js';
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { distance, formatDistance } from '@talcmap/core';
import type { ElevationService, LonLat, ProfileSample } from '@talcmap/core';
import { registerDialog, showDialog } from '../../app/slots.js';
import { basemap } from '../../map/view.js';
import { toolId } from '../../state/ui.js';
import { DialogHeader } from '../../ui/index.js';
import { analyseProfile } from './profile.js';
import { signal } from '@preact/signals';
export const measure = signal<{ a: LonLat; b: LonLat | null } | null>(null);

interface Request {
  a: LonLat;
  b: LonLat;
  service: ElevationService;
}
function TerrainDialog({ a, b, service, close }: Request & { close: () => void }): JSX.Element {
  const [samples, setSamples] = useState<ProfileSample[] | null>(null);
  const metres = distance(a, b);
  useEffect(() => {
    let active = true;
    void service
      .profile([a, b], { samples: 161 })
      .then((points) => {
        if (active) setSamples(points);
      })
      .catch(() => {
        if (active) setSamples([]);
      });
    return () => {
      active = false;
    };
  }, [a, b, service]);
  const stats = samples && analyseProfile(samples);
  return (
    <>
      <DialogHeader title="Terrain profile" close={close} />
      <div class="k-db">
        <b>
          {formatDistance(metres)} · {service.name}
        </b>
        {!samples ? (
          <p role="status">Reading heights…</p>
        ) : !stats ? (
          <p role="status">
            Height data is missing along this line. Check offline coverage or shorten the line.
          </p>
        ) : (
          <>
            <ProfileChart samples={samples} stats={stats} />
            <div class="k-note">
              Height {Math.round(stats.low)}–{Math.round(stats.high)} m · Ascent{' '}
              {Math.round(stats.ascent)} m · Descent {Math.round(stats.descent)} m · Steepest grade{' '}
              {Math.round(stats.steepest * 100)}%
            </div>
            <b>
              {stats.firstObstruction === null
                ? 'No sampled ground crosses the sight line'
                : `Ground crosses the sight line at ${formatDistance(stats.firstObstruction)}`}
            </b>
            <p class="k-note">
              The dashed line joins points 1.7 m above each end. This estimate uses 161 ground
              samples and excludes buildings, trees and Earth curvature.
            </p>
          </>
        )}
      </div>
    </>
  );
}
export function TerrainButton(): JSX.Element | null {
  const m = measure.value,
    service = basemap.value?.elevation;
  if (toolId.value !== 'measure' || !m?.b || !service || distance(m.a, m.b) < 1) return null;
  const { a, b } = m;
  return (
    <button type="button" class="t-hbtn" onClick={() => showDialog('terrain', { a, b, service })}>
      Terrain profile
    </button>
  );
}
registerDialog<Request>({
  id: 'terrain',
  title: 'Terrain profile',
  wide: true,
  render: (request, close) => <TerrainDialog {...request} close={close} />,
});
