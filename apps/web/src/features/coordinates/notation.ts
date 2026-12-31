import { forward, toPoint } from 'mgrs';
import proj4 from 'proj4';
import type { LonLat } from '@talcmap/core';
import type { CoordinateFormatter } from '../../map/formatters.js';

// EPSG:27700 with a Helmert datum shift. Approximate, no OSTN15 grid file required.
export const british = proj4(
  'EPSG:4326',
  '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs',
);
const letters = 'ABCDEFGHJKLMNOPQRSTUVWXYZ';
function square(e: number, n: number): string {
  const column = e + 10,
    row = 19 - n;
  return (
    letters[Math.floor(row / 5) * 5 + Math.floor(column / 5)]! +
    letters[(row % 5) * 5 + (column % 5)]!
  );
}
const squares = new Map<string, LonLat>();
for (let e = 0; e < 7; e++)
  for (let n = 0; n < 13; n++) squares.set(square(e, n), [e * 100000, n * 100000]);

export const bng: CoordinateFormatter = {
  id: 'bng',
  name: 'British National Grid',
  prefix: 'OS',
  blank: '·· ···· ····',
  format(p, precision = 8) {
    if (p[0] < -10 || p[0] > 4 || p[1] < 49 || p[1] > 62) return 'Outside grid';
    const [e, n] = british.forward<LonLat>([...p]);
    if (e < 0 || n < 0 || e >= 700000 || n >= 1300000) return 'Outside grid';
    const digits = (v: number) =>
      String(Math.floor(v % 100000))
        .padStart(5, '0')
        .slice(0, Math.max(1, precision / 2));
    return [square(Math.floor(e / 100000), Math.floor(n / 100000)), digits(e), digits(n)].join(' ');
  },
  parse(text) {
    const ref = text.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z]{2}(?:\d\d){1,5}$/.test(ref)) return null;
    const origin = squares.get(ref.slice(0, 2));
    if (!origin) return null;
    const split = ref.length / 2 + 1,
      unit = 10 ** (7 - split);
    return british.inverse<LonLat>([
      origin[0] + (Number(ref.slice(2, split)) + 0.5) * unit,
      origin[1] + (Number(ref.slice(split)) + 0.5) * unit,
    ]);
  },
};
export const mgrs: CoordinateFormatter = {
  id: 'mgrs',
  name: 'Military Grid Reference System',
  prefix: 'MGRS',
  blank: '··· ·· ···· ····',
  format(p, precision = 8) {
    if (p[1] < -80 || p[1] > 84 || Math.abs(p[0]) > 180) return 'Outside grid';
    const size = Math.min(5, Math.max(1, Math.floor(precision / 2)));
    const code = forward([...p], size);
    return [
      code.slice(0, -2 * size - 2),
      code.slice(-2 * size - 2, -2 * size),
      code.slice(-2 * size, -size),
      code.slice(-size),
    ].join(' ');
  },
  parse(text) {
    const ref = text.replace(/\s+/g, '').toUpperCase();
    if (!/^(?:0?[1-9]|[1-5]\d|60)[C-HJ-NP-X][A-HJ-NP-Z][A-HJ-NP-V](?:\d\d){1,5}$/.test(ref))
      return null;
    try {
      const at = toPoint(ref);
      return at.every(Number.isFinite) && at[1] >= -80 && at[1] <= 84 && Math.abs(at[0]) <= 180
        ? at
        : null;
    } catch {
      return null;
    }
  },
};
