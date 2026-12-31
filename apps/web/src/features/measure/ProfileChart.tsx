import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { ProfileSample } from '@talcmap/core';
import { formatDistance } from '@talcmap/core';
import type { analyseProfile } from './profile.js';
import './profile.css';

type Stats = NonNullable<ReturnType<typeof analyseProfile>>;

export function ProfileChart({
  samples,
  stats,
}: {
  samples: ProfileSample[];
  stats: Stats;
}): JSX.Element {
  const last = samples.length - 1;
  const [index, setIndex] = useState(last);
  const total = samples[last]!.distance;
  const point = samples[index]!;
  const current = Math.round(point.height!) + ' m';
  const dist = formatDistance(point.distance);
  const x = (s: ProfileSample) => (100 * s.distance) / total;
  const gap = Math.max(1, Math.ceil((stats.high + 2 - stats.low) / 4));
  const y = (h: number) => 94 - (86 * (h - stats.low)) / (gap * 4);
  const points = samples.map((s) => [x(s), y(s.height!)].join(',')).join(' ');
  const pos = { left: x(point) + '%', top: y(point.height!) + '%' };
  const sampleAt = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setIndex(Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) * last) / box.width))));
  };
  return (
    <div class="t-profile">
      <div class="t-profile-value">
        <b>{current}</b> at {dist}
      </div>
      <div
        class="t-plot"
        role="slider"
        tabIndex={0}
        aria-label="Distance along line"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={current + ' at ' + dist}
        onPointerMove={sampleAt}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          sampleAt(e);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setIndex(last);
        }}
        onKeyDown={(e) => {
          const next: Record<string, number> = {
            ArrowLeft: index - 1,
            ArrowRight: index + 1,
            Home: 0,
            End: last,
          };
          const i = next[e.key];
          if (i === undefined) return;
          e.preventDefault();
          e.stopPropagation();
          setIndex(Math.max(0, Math.min(last, i)));
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} class="t-yline" style={{ top: y(stats.low + gap * i) + '%' }}>
            {Math.abs(y(stats.low + gap * i) - y(point.height!)) > 12 && (
              <span>{Math.round(stats.low + gap * i)} m</span>
            )}
          </div>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((n) => (
          <span key={n} class="t-xtick" style={{ left: n * 100 + '%' }}>
            {formatDistance(n * total)}
          </span>
        ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            'Ground height from ' +
            Math.round(samples[0]!.height!) +
            ' to ' +
            Math.round(samples[last]!.height!) +
            ' metres'
          }
        >
          <defs>
            <linearGradient id="profile-fade" x2="0" y2="1">
              <stop stop-color="currentColor" stop-opacity=".19" />
              <stop offset="1" stop-color="currentColor" stop-opacity=".01" />
            </linearGradient>
          </defs>
          <polygon points={'0,100 ' + points + ' 100,100'} fill="url(#profile-fade)" />
          <line
            x1="0"
            y1={y(samples[0]!.height! + 1.7)}
            x2="100"
            y2={y(samples[last]!.height! + 1.7)}
            stroke="#68778f"
            stroke-dasharray="5 5"
            vector-effect="non-scaling-stroke"
            stroke-width="1.4"
          />
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linejoin="round"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <i class="t-track" style={{ left: pos.left }} />
        <i class="t-height-line" style={{ top: pos.top }} />
        <i class="t-live-dot" style={pos} />
        <b class="t-height" style={{ top: pos.top }}>
          {current}
        </b>
      </div>
    </div>
  );
}
