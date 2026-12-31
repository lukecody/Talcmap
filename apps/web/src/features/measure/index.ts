// Measure: click two points for the distance between them and the bearing in degrees and mils.

import { measure, TerrainButton } from './Terrain.js';
import type { LonLat } from '@talcmap/core';
import { distance, formatBearing, formatDistance, initialBearing } from '@talcmap/core';
import { esc, num } from '../../overlay/index.js';
import { cursor } from '../../state/ui.js';
import { registerTool } from '../../tools/registry.js';

/** The words on the measuring line: `1.24 km · 045° · 0800 mils`. */
export function measureText(a: Readonly<LonLat>, b: Readonly<LonLat>): string {
  return `${formatDistance(distance(a, b))} · ${formatBearing(initialBearing(a, b))}`;
}

registerTool({
  id: 'measure',
  label: 'Measure',
  icon: 'ruler',
  shortcut: 'M',
  order: 70,
  cursor: 'crosshair',
  hint: 'Click two points for distance and bearing.',
  Options: TerrainButton,
  onDeactivate() {
    measure.value = null;
  },
  onDown(pointer) {
    const m = measure.value;
    measure.value = !m || m.b ? { a: pointer.lonLat, b: null } : { a: m.a, b: pointer.lonLat };
    return 'capture';
  },
  onKey(event) {
    if (event.key === 'Escape' && measure.value) {
      measure.value = null;
      return true;
    }
    return false;
  },
  draft(ctx) {
    const m = measure.value;
    if (!m) return '';
    const end = m.b ?? cursor.value ?? m.a;
    const a = ctx.projection.project(m.a);
    const b = ctx.projection.project(end);
    let out = `<path d="M${num(a[0])} ${num(a[1])}L${num(b[0])} ${num(b[1])}" stroke="#101012" stroke-width="1.6" stroke-dasharray="6 4"/>`;
    for (const p of [a, b]) {
      out += `<circle cx="${num(p[0])}" cy="${num(p[1])}" r="4" fill="#101012" stroke="#fff" stroke-width="1.5"/>`;
    }
    if (distance(m.a, end) > 1) {
      const text = measureText(m.a, end);
      const x = (a[0] + b[0]) / 2;
      const y = (a[1] + b[1]) / 2 - 16;
      const w = text.length * 6.6 + 18;
      out += `<rect x="${num(x - w / 2)}" y="${num(y - 12)}" width="${num(w)}" height="24" rx="12" fill="#101012"/>`;
      out += `<text class="t-measure" x="${num(x)}" y="${num(y)}" font-size="12" font-weight="500" fill="#fff" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>`;
    }
    return out;
  },
});
