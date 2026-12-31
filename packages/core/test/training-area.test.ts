import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  TRAINING_AREA,
  buildTrainingArea,
  distance,
  inTrainingArea,
  initialBearing,
  lonLatToTrainingArea,
  lonLatToWorldPixel,
  trainingAreaBounds,
  trainingAreaFromGridRef,
  trainingAreaGeoJSON,
  trainingAreaGridRef,
  trainingAreaGridRefXY,
  trainingAreaHeight,
  trainingAreaSvg,
  trainingAreaTerrain,
  trainingAreaToLonLat,
  trainingAreaXYFromGridRef,
} from '../src/index.js';

interface Reference {
  svgLength: number;
  svgSha256: string;
  labels: unknown[];
  places: unknown[];
  heights: { x: number; y: number; h: number }[];
}
const reference = JSON.parse(
  readFileSync(new URL('./fixtures/terrain.v1.json', import.meta.url), 'utf8'),
) as Reference;

describe('training area: same ground as the prototype', () => {
  const terrain = buildTrainingArea();

  it('draws exactly the SVG the prototype drew', () => {
    const svg = trainingAreaSvg(terrain);
    expect(svg.length).toBe(reference.svgLength);
    expect(createHash('sha256').update(svg).digest('hex')).toBe(reference.svgSha256);
  });

  it('has the same labels, places and heights', () => {
    expect(terrain.labels).toEqual(reference.labels);
    expect(terrain.places).toEqual(reference.places);
    for (const s of reference.heights) expect(terrain.height(s.x, s.y)).toBe(s.h);
  });

  it('is deterministic: two builds are identical', () => {
    const again = buildTrainingArea();
    expect(again.woods).toEqual(terrain.woods);
    expect(again.buildings).toEqual(terrain.buildings);
    expect(again.pond).toEqual(terrain.pond);
    expect(again.contours).toEqual(terrain.contours);
  });

  it('caches the shared copy', () => {
    expect(trainingAreaTerrain()).toBe(trainingAreaTerrain());
  });

  it('has the expected features', () => {
    expect(terrain.woods).toHaveLength(12);
    expect(terrain.roads.map((r) => r.class)).toEqual([
      'main',
      'minor',
      'minor',
      'minor',
      'minor',
      'track',
      'track',
      'track',
    ]);
    expect(terrain.buildings).toHaveLength(26 + 22 + 18 + 5);
    expect(terrain.contours.map((c) => c.level)).toEqual(
      Array.from({ length: 19 }, (_, i) => 40 + i * 10),
    );
    expect(terrain.contours.filter((c) => c.index).map((c) => c.level)).toEqual([
      50, 100, 150, 200,
    ]);
    expect(terrain.grid.eastings.map((g) => g.label)).toEqual([
      '40',
      '41',
      '42',
      '43',
      '44',
      '45',
      '46',
      '47',
      '48',
      '49',
      '50',
    ]);
    expect(terrain.grid.northings.map((g) => g.label)).toEqual([
      '37',
      '36',
      '35',
      '34',
      '33',
      '32',
      '31',
      '30',
    ]);
  });
});

describe('training area: anchor and conversions', () => {
  it('puts the south-west corner at latitude 0, longitude 0', () => {
    expect(trainingAreaToLonLat([0, TRAINING_AREA.height])).toEqual([0, 0]);
    expect(lonLatToTrainingArea([0, 0])).toEqual([0, 7000]);
    const [west, south, east, north] = trainingAreaBounds();
    expect([west, south]).toEqual([0, 0]);
    expect(east).toBeCloseTo(0.0898315, 6);
    expect(north).toBeCloseTo(0.0628821, 6);
  });

  it('round-trips area metres through lon/lat to well under a millimetre', () => {
    for (const p of [
      [0, 0],
      [10000, 7000],
      [5215, 3625],
      [1234.5, 6789.25],
      [-200, 3900],
    ] as [number, number][]) {
      const back = lonLatToTrainingArea(trainingAreaToLonLat(p));
      expect(back[0]).toBeCloseTo(p[0], 6);
      expect(back[1]).toBeCloseTo(p[1], 6);
    }
  });

  it('agrees with great-circle distance and bearing across the area', () => {
    const sw = trainingAreaToLonLat([0, 7000]);
    const se = trainingAreaToLonLat([10000, 7000]);
    const nw = trainingAreaToLonLat([0, 0]);
    const ne = trainingAreaToLonLat([10000, 0]);
    expect(distance(sw, se)).toBeCloseTo(10000, 3);
    expect(distance(sw, nw)).toBeCloseTo(7000, 3);
    expect(Math.abs(distance(sw, ne) - Math.hypot(10000, 7000))).toBeLessThan(0.01);
    expect(Math.abs(distance(nw, ne) - 10000)).toBeLessThan(0.01);
    expect(initialBearing(sw, nw)).toBeCloseTo(0, 6);
    expect(initialBearing(sw, se)).toBeCloseTo(90, 6);
    // One grid square is one kilometre wherever it is on the area.
    const a = trainingAreaToLonLat([4000, 2000]);
    const b = trainingAreaToLonLat([5000, 2000]);
    expect(distance(a, b)).toBeCloseTo(1000, 3);
  });

  it('is drawn without visible distortion in Web Mercator', () => {
    // A 1 km square near the top of the area: its width and height in pixels match to 1 in 10^6.
    const z = 14;
    const p = lonLatToWorldPixel(trainingAreaToLonLat([9000, 1000]), z);
    const e = lonLatToWorldPixel(trainingAreaToLonLat([10000, 1000]), z);
    const n = lonLatToWorldPixel(trainingAreaToLonLat([9000, 0]), z);
    const w = e[0] - p[0];
    const h = p[1] - n[1];
    expect(Math.abs(w / h - 1)).toBeLessThan(1e-6);
  });

  it('knows what is on the area', () => {
    expect(inTrainingArea(trainingAreaToLonLat([5000, 3500]))).toBe(true);
    expect(inTrainingArea([0.2, 0.03])).toBe(false);
    expect(inTrainingArea([-0.001, 0.03])).toBe(false);
  });

  it('reads heights by position', () => {
    const top = reference.heights.find((s) => s.x === 6800)!;
    expect(trainingAreaHeight(trainingAreaToLonLat([top.x, top.y]))).toBeCloseTo(top.h, 6);
  });
});

describe('training area: grid references', () => {
  it('matches the prototype in area metres', () => {
    expect(trainingAreaGridRefXY(5215, 3622, 8)).toBe('4521 3337');
    expect(trainingAreaGridRefXY(5215, 3622, 6)).toBe('452 333');
    expect(trainingAreaGridRefXY(5215, 3622, 4)).toBe('45 33');
    expect(trainingAreaGridRefXY(5215, 3622)).toBe('4521 3337');
    expect(trainingAreaXYFromGridRef('4521 3337')).toEqual([5215, 3625]);
    expect(trainingAreaXYFromGridRef('45213337')).toEqual([5215, 3625]);
    expect(trainingAreaXYFromGridRef('452 333')).toEqual([5250, 3650]);
    expect(trainingAreaXYFromGridRef('45 33')).toEqual([5500, 3500]);
    expect(trainingAreaXYFromGridRef('9999 9999')).toBeNull();
    expect(trainingAreaXYFromGridRef('453')).toBeNull();
    expect(trainingAreaXYFromGridRef('Millbrook')).toBeNull();
  });

  it('works from lon/lat and back', () => {
    const p = trainingAreaToLonLat([5215, 3622]);
    expect(trainingAreaGridRef(p)).toBe('4521 3337');
    expect(trainingAreaGridRef(p, 6)).toBe('452 333');
    const centre = trainingAreaFromGridRef('4521 3337')!;
    const xy = lonLatToTrainingArea(centre);
    expect(xy[0]).toBeCloseTo(5215, 6);
    expect(xy[1]).toBeCloseTo(3625, 6);
    expect(trainingAreaGridRef(centre)).toBe('4521 3337');
    expect(trainingAreaFromGridRef('9999 9999')).toBeNull();
  });

  it('gives every 10 m square its own reference, there and back', () => {
    for (let x = 5; x < 10000; x += 990) {
      for (let y = 5; y < 7000; y += 990) {
        const ref = trainingAreaGridRefXY(x, y, 8);
        expect(trainingAreaXYFromGridRef(ref)).toEqual([x, y]);
        expect(trainingAreaGridRef(trainingAreaFromGridRef(ref)!, 8)).toBe(ref);
      }
    }
  });
});

describe('training area: GeoJSON', () => {
  const fc = trainingAreaGeoJSON();
  const layer = (name: string) => fc.features.filter((f) => f.properties['layer'] === name);

  it('has every layer', () => {
    expect(fc.type).toBe('FeatureCollection');
    expect(layer('area')).toHaveLength(1);
    expect(layer('wood')).toHaveLength(12);
    expect(layer('road')).toHaveLength(8);
    expect(layer('building')).toHaveLength(71);
    expect(layer('river')).toHaveLength(1);
    expect(layer('water')).toHaveLength(1);
    expect(layer('grid')).toHaveLength(11 + 8);
    expect(layer('label').length).toBe(reference.labels.length);
    expect(layer('contour').length).toBeGreaterThan(10);
    expect(layer('contour').every((f) => typeof f.properties['elevation'] === 'number')).toBe(true);
  });

  it('is in lon/lat on the area, with closed anticlockwise rings', () => {
    const [west, south, east, north] = trainingAreaBounds();
    const pad = 0.01;
    const flat = (g: unknown): number[][] => {
      const out: number[][] = [];
      const walk = (v: unknown): void => {
        if (Array.isArray(v) && typeof v[0] === 'number') out.push(v as number[]);
        else if (Array.isArray(v)) v.forEach(walk);
      };
      walk(g);
      return out;
    };
    for (const f of fc.features) {
      for (const [lon, lat] of flat(f.geometry.coordinates)) {
        expect(lon).toBeGreaterThan(west - pad);
        expect(lon).toBeLessThan(east + pad);
        expect(lat).toBeGreaterThan(south - pad);
        expect(lat).toBeLessThan(north + pad);
      }
      if (f.geometry.type === 'Polygon') {
        const ring = f.geometry.coordinates[0]!;
        expect(ring[0]).toEqual(ring[ring.length - 1]);
        let twice = 0;
        for (let i = 1; i < ring.length; i++) {
          twice += ring[i - 1]![0]! * ring[i]![1]! - ring[i]![0]! * ring[i - 1]![1]!;
        }
        expect(twice).toBeGreaterThan(0);
      }
    }
  });

  it('places Millbrook where the grid says it is', () => {
    const millbrook = layer('label').find((f) => f.properties['text'] === 'Millbrook')!;
    expect(millbrook.geometry.type).toBe('Point');
    // The label sits 260 m north of the village at 5300, 3300.
    const xy = lonLatToTrainingArea(millbrook.geometry.coordinates as [number, number]);
    expect(xy[0]).toBeCloseTo(5300, 1);
    expect(xy[1]).toBeCloseTo(3040, 1);
  });
});
