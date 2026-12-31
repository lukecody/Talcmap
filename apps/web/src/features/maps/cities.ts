// GeoNames cities5000, CC BY 4.0. See docs/features/maps.md and scripts/build-places.py.
// Decode only for real-map searches. No query or location is sent to a search provider.
import { gunzipSync, strFromU8 } from 'fflate';
import type { PlaceResult } from '../../map/basemaps.js';
import url from './cities.bin?url';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
async function load() {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Place index unavailable');
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const countries = new Map<string, { country: string; region: string }>();
  const rows = strFromU8(gunzipSync(new Uint8Array(await res.arrayBuffer())))
    .split('\n')
    .map((row) => {
      const [name = '', alias = '', code = '', lon, lat] = row.split('\t');
      let place = countries.get(code);
      if (!place) {
        const country = names.of(code) ?? code;
        place = { country, region: fold(country + ' ' + code) };
        countries.set(code, place);
      }
      return {
        name,
        country: place.country,
        local: fold(name),
        alias: fold(alias),
        region: place.region,
        lon: Number(lon),
        lat: Number(lat),
      };
    });
  // Only visit candidates for the first two characters. Keep GeoNames population
  // order and index each row once per prefix, even for repeated words and aliases.
  const buckets = new Map<string, typeof rows>();
  for (const row of rows) {
    const add = (prefix: string) => {
      if (prefix.length < 2) return;
      const bucket = buckets.get(prefix);
      if (!bucket) buckets.set(prefix, [row]);
      else if (bucket.at(-1) !== row) bucket.push(row);
    };
    add(row.local.slice(0, 2));
    add(row.alias.slice(0, 2));
    for (let i = row.local.indexOf(' '); i >= 0; i = row.local.indexOf(' ', i + 1))
      add(row.local.slice(i + 1, i + 3));
  }
  return buckets;
}
let index: ReturnType<typeof load> | undefined;
export async function cities(query: string): Promise<PlaceResult[]> {
  const [q, region = ''] = fold(query)
    .split(',')
    .map((s) => s.trim());
  if (!q || q.length < 2) return [];
  const buckets = await (index ??= load().catch((e: unknown) => {
    index = undefined;
    throw e;
  }));
  const rows = buckets.get(q.slice(0, 2));
  if (!rows) return [];
  const matches: PlaceResult[][] = [[], [], []];
  for (const row of rows) {
    const rank =
      row.local === q || row.alias === q
        ? 0
        : row.local.startsWith(q) || row.alias.startsWith(q)
          ? 1
          : row.local.includes(' ' + q)
            ? 2
            : -1;
    if (rank < 0 || matches[rank]!.length >= 8 || !row.region.includes(region)) continue;
    matches[rank]!.push({
      name: row.name,
      detail: row.country + ' · GeoNames',
      at: [row.lon, row.lat],
      zoom: 12,
    });
  }
  return matches.flat().slice(0, 8);
}
