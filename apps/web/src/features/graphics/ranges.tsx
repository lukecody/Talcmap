// Range rings and arcs in the inspector: presets for a ring's radii, and an arc's limits and
// ranges as numbers. The presets are the user's own figures, kept on the device; Talcmap ships
// only a few neutral examples and no weapon data.

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { GraphicItem } from '@talcmap/core';
import {
  RING_KEYS,
  degToMils,
  destination,
  distance,
  formatDistance,
  initialBearing,
  normaliseBearing,
  ringRadii,
  roundLonLat,
  sectorOf,
  updateItem,
} from '@talcmap/core';
import { registerCommand } from '../../app/commands.js';
import { registerDialog, registerMenuEntry, showDialog } from '../../app/slots.js';
import { edit } from '../../state/board.js';
import { setSetting, setting } from '../../state/settings.js';
import { screen } from '../../state/ui.js';
import { DialogHeader, Icon } from '../../ui/index.js';
import { registerGraphicExtra } from '../control-measures/inspector.js';
import { draftProps } from './render.js';

/** A named set of ring radii. */
export interface RangePreset {
  /** What the user calls it. */
  name: string;
  /** Radii in metres, smallest first. Up to four. */
  radii: number[];
}

/** The presets a new device starts with: plain distances, not any weapon's. */
export const EXAMPLE_PRESETS: readonly RangePreset[] = [
  { name: 'Short', radii: [300, 600] },
  { name: 'Medium', radii: [1000, 2000] },
  { name: 'Long', radii: [5000, 10000] },
];

const PRESETS_KEY = 'ranges.presets';

/** Reads presets from saved text. Anything that is not a list of presets gives the examples. */
export function parsePresets(saved: unknown): RangePreset[] {
  if (typeof saved !== 'string' || !saved) return EXAMPLE_PRESETS.map((p) => ({ ...p }));
  try {
    const list = JSON.parse(saved) as unknown;
    if (!Array.isArray(list)) throw new Error('not a list');
    return list
      .filter((p): p is RangePreset => {
        const preset = p as RangePreset | null;
        return (
          typeof preset === 'object' &&
          preset !== null &&
          typeof preset.name === 'string' &&
          Array.isArray(preset.radii)
        );
      })
      .map((p) => ({
        name: p.name.slice(0, 40),
        radii: p.radii
          .filter((r) => typeof r === 'number' && Number.isFinite(r) && r > 0 && r < 2e7)
          .sort((a, b) => a - b)
          .slice(0, RING_KEYS.length),
      }));
  } catch {
    return EXAMPLE_PRESETS.map((p) => ({ ...p }));
  }
}

/** The user's range presets. */
export function rangePresets(): RangePreset[] {
  return parsePresets(setting<string>(PRESETS_KEY).value);
}

function savePresets(list: readonly RangePreset[]): void {
  setSetting(PRESETS_KEY, JSON.stringify(list));
}

/** A ring's `props` for a set of radii: `r1`, `r2`... with any other keys kept. */
export function ringProps(
  props: Record<string, unknown> | undefined,
  radii: readonly number[],
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...props };
  RING_KEYS.forEach((key, i) => {
    const r = radii[i];
    if (r === undefined) delete next[key];
    else next[key] = r;
  });
  return next;
}

/** Radii typed as text (`300, 600` or `1.5km 3km`) as metres. */
export function parseRadii(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(km|m)?/gi)) {
    const n = Number(m[1]) * (m[2]?.toLowerCase() === 'km' ? 1000 : 1);
    if (Number.isFinite(n) && n > 0) out.push(Math.round(n));
  }
  return out.sort((a, b) => a - b).slice(0, RING_KEYS.length);
}

function RingExtra({ item }: { item: GraphicItem }): JSX.Element {
  const now = ringRadii(item.props).join(',');
  return (
    <div class="k-f">
      <span class="k-flab">Presets</span>
      <div class="g-presets">
        {rangePresets().map((preset, i) => (
          <button
            type="button"
            class="k-btn"
            key={`${i}${preset.name}`}
            aria-pressed={preset.radii.join(',') === now}
            title={preset.radii.map(formatDistance).join(', ')}
            onClick={() => {
              const props = ringProps(item.props, preset.radii);
              // The next ring drawn starts with the same radii.
              draftProps.ring = ringProps(undefined, preset.radii);
              edit((b) => updateItem(b, item.id, { props }));
            }}
          >
            {preset.name}
          </button>
        ))}
        <button
          type="button"
          class="k-btn"
          aria-label="Edit presets"
          title="Edit presets"
          onClick={() => void showDialog('ranges')}
        >
          <Icon name="edit" size={15} />
        </button>
      </div>
      <span class="k-note">
        Rings are true to scale. Drag a dot to resize a ring; drag the small dot to add one.
      </span>
    </div>
  );
}

function NumberRow({
  label,
  value,
  note,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  note?: string;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
}): JSX.Element {
  return (
    <label class="k-f">
      <span>
        {label}
        {note && <small class="g-mils"> {note}</small>}
      </span>
      <input
        class="k-in"
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onInput={(event) => {
          const n = event.currentTarget.valueAsNumber;
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </label>
  );
}

const mils = (deg: number): string =>
  `${String(Math.round(degToMils(normaliseBearing(deg))) % 6400).padStart(4, '0')} mils`;

function SectorExtra({ item }: { item: GraphicItem }): JSX.Element | null {
  const [centre, left, right] = item.pts;
  const sector = sectorOf(item.pts, item.props);
  if (!centre || !left || !right || !sector) return null;
  const set = (patch: Record<string, unknown>, field: string): void => {
    edit((b) => updateItem(b, item.id, patch), { key: `${item.id}:${field}` });
  };
  const limits = (leftDeg: number, rightDeg: number, max: number): void =>
    set(
      {
        pts: [
          centre,
          roundLonLat(destination(centre, leftDeg, max)),
          roundLonLat(destination(centre, rightDeg, max)),
        ],
      },
      'limits',
    );
  const leftDeg = Math.round(normaliseBearing(sector.left));
  const rightDeg = Math.round(normaliseBearing(sector.right));
  return (
    <>
      <div class="k-two">
        <NumberRow
          label="Left limit (°)"
          note={mils(sector.left)}
          value={leftDeg}
          min={0}
          max={360}
          step={1}
          onChange={(n) => limits(n, sector.right, sector.max)}
        />
        <NumberRow
          label="Right limit (°)"
          note={mils(sector.right)}
          value={rightDeg}
          min={0}
          max={360}
          step={1}
          onChange={(n) => limits(sector.left, n, sector.max)}
        />
      </div>
      <div class="k-two">
        <NumberRow
          label="Nearest (metres)"
          value={Math.round(sector.min)}
          min={0}
          max={500000}
          step={50}
          onChange={(n) => set({ props: { ...item.props, min: Math.max(0, n) } }, 'min')}
        />
        <NumberRow
          label="Furthest (metres)"
          value={Math.round(distance(centre, left))}
          min={10}
          max={500000}
          step={50}
          onChange={(n) =>
            limits(initialBearing(centre, left), initialBearing(centre, right), Math.max(10, n))
          }
        />
      </div>
      <span class="k-note">
        Bearings are from true north. The arc is true to scale: drag the dots on its limits.
      </span>
    </>
  );
}

registerGraphicExtra('range-ring', RingExtra);
registerGraphicExtra('range-sector', SectorExtra);

function PresetsDialog({ close }: { close: () => void }): JSX.Element {
  const [list, setList] = useState<{ name: string; radii: string }[]>(() =>
    rangePresets().map((p) => ({ name: p.name, radii: p.radii.join(', ') })),
  );
  const change = (next: { name: string; radii: string }[]): void => {
    setList(next);
    savePresets(next.map((row) => ({ name: row.name.trim(), radii: parseRadii(row.radii) })));
  };
  return (
    <>
      <DialogHeader title="Range presets" close={close} />
      <div class="k-db">
        <p class="k-note">
          Your own distances for range rings, in metres. Talcmap holds no weapon data: put in the
          figures your unit works to.
        </p>
        {list.map((row, i) => (
          <div class="g-preset" key={i}>
            <input
              class="k-in"
              aria-label="Preset name"
              placeholder="Name"
              maxLength={40}
              value={row.name}
              onInput={(event) =>
                change(
                  list.map((r, j) => (j === i ? { ...r, name: event.currentTarget.value } : r)),
                )
              }
            />
            <input
              class="k-in"
              aria-label="Radii in metres"
              placeholder="300, 600"
              value={row.radii}
              onInput={(event) =>
                change(
                  list.map((r, j) => (j === i ? { ...r, radii: event.currentTarget.value } : r)),
                )
              }
            />
            <button
              type="button"
              class="k-btn icon"
              aria-label={`Remove ${row.name || 'preset'}`}
              onClick={() => change(list.filter((_, j) => j !== i))}
            >
              <Icon name="bin" size={16} />
            </button>
          </div>
        ))}
        <div>
          <button
            type="button"
            class="k-btn"
            onClick={() => change([...list, { name: '', radii: '' }])}
          >
            Add a preset
          </button>
        </div>
      </div>
      <div class="k-df">
        <span class="k-push" />
        <button type="button" class="k-btn primary" onClick={close}>
          Done
        </button>
      </div>
    </>
  );
}

registerDialog({
  id: 'ranges',
  title: 'Range presets',
  render: (_props, close) => <PresetsDialog close={close} />,
});

registerCommand({
  id: 'ranges.presets',
  title: 'Range presets',
  group: 'Board',
  icon: 'settings',
  when: () => screen.value === 'editor',
  run: () => void showDialog('ranges'),
});
registerMenuEntry({ menu: 'board', command: 'ranges.presets', order: 72, group: 'app' });
