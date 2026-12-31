import { describe, expect, it } from 'vitest';
import type { HeightTile, LonLat } from '@talcmap/core';
import {
  countTiles,
  createLru,
  decodeTerrarium,
  demElevation,
  distance,
  linePositions,
  lonLatToTilePoint,
  parentTile,
  terrariumEncode,
  terrariumHeight,
  tileAt,
  tileBounds,
  tileFromId,
  tileId,
  tilePointToLonLat,
  tileRange,
  tileRangeCount,
  tileTouches,
  tilesInBounds,
  trainingAreaBounds,
  trainingAreaElevation,
  trainingAreaHeight,
} from '@talcmap/core';

describe('tile arithmetic', () => {
  it('finds the tile that holds a position', () => {
    expect(tileAt([-2.16, 51.21], 14)).toEqual({ z: 14, x: 8093, y: 5469 });
    expect(tileAt([-2.16, 51.21], 0)).toEqual({ z: 0, x: 0, y: 0 });
    expect(tileAt([0, 0], 1)).toEqual({ z: 1, x: 1, y: 1 });
    expect(tileAt([180, -89], 3)).toEqual({ z: 3, x: 7, y: 7 });
    expect(tileAt([-180, 89], 3)).toEqual({ z: 3, x: 0, y: 0 });
  });

  it('round-trips tile points and positions', () => {
    for (const p of [
      [-2.16, 51.21],
      [139.7, 35.68],
      [-70.6, -33.45],
    ] as LonLat[]) {
      const back = tilePointToLonLat(lonLatToTilePoint(p, 12), 12);
      expect(back[0]).toBeCloseTo(p[0], 9);
      expect(back[1]).toBeCloseTo(p[1], 9);
    }
  });

  it('gives the ground a tile covers, and its parent', () => {
    const tile = { z: 14, x: 8093, y: 5469 };
    const [west, south, east, north] = tileBounds(tile);
    expect(west).toBeLessThan(-2.16);
    expect(east).toBeGreaterThan(-2.16);
    expect(south).toBeLessThan(51.21);
    expect(north).toBeGreaterThan(51.21);
    expect(east - west).toBeCloseTo(360 / 2 ** 14, 12);
    expect(parentTile(tile)).toEqual({ z: 13, x: 4046, y: 2734 });
    expect(parentTile(tile, 14)).toEqual({ z: 0, x: 0, y: 0 });
    expect(parentTile(tile, 99)).toEqual({ z: 0, x: 0, y: 0 });
  });

  it('covers a box with tiles, without spilling over exact tile edges', () => {
    const one = tileBounds({ z: 10, x: 505, y: 341 });
    expect(tileRange(one, 10)).toEqual({ z: 10, minX: 505, minY: 341, maxX: 505, maxY: 341 });
    expect(tileRangeCount(tileRange(one, 11))).toBe(4);
    expect(tileRangeCount(tileRange(one, 14))).toBe(256);
    // One tile at each zoom up to 10, then the pyramid under it.
    expect(countTiles(one, 0, 14)).toBe(11 + 4 + 16 + 64 + 256);
    const tiles = tilesInBounds(one, 9, 11);
    expect(tiles).toHaveLength(1 + 1 + 4);
    expect(tiles[0]).toEqual({ z: 9, x: 252, y: 170 });
    expect(tiles.every((t) => tileTouches(t, one))).toBe(true);
    expect(tileTouches({ z: 10, x: 506, y: 341 }, one)).toBe(false);
  });

  it('counts a 50 km box as the research says: about 1,600 tiles to zoom 14', () => {
    // 50 x 50 km test area.
    const box: [number, number, number, number] = [-2.36, 51.0, -1.64, 51.45];
    expect(distance([box[0], 51.2], [box[2], 51.2])).toBeGreaterThan(49_000);
    const n = countTiles(box, 0, 14);
    expect(n).toBeGreaterThan(1200);
    expect(n).toBeLessThan(2200);
  });
});

describe('Hilbert tile ids', () => {
  it('numbers the first tiles as the PMTiles specification does', () => {
    expect(tileId(0, 0, 0)).toBe(0);
    expect(tileId(1, 0, 0)).toBe(1);
    expect(tileId(1, 0, 1)).toBe(2);
    expect(tileId(1, 1, 1)).toBe(3);
    expect(tileId(1, 1, 0)).toBe(4);
    expect(tileId(2, 0, 0)).toBe(5);
    expect(tileId(12, 3423, 1763)).toBe(19078479);
  });

  it('round-trips, with every id of a zoom level used exactly once', () => {
    const seen = new Set<number>();
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 16; y++) {
        const id = tileId(4, x, y);
        expect(tileFromId(id)).toEqual({ z: 4, x, y });
        seen.add(id);
      }
    }
    expect(seen.size).toBe(256);
    expect(Math.min(...seen)).toBe(85);
    expect(Math.max(...seen)).toBe(85 + 255);
    for (const [z, x, y] of [
      [14, 8093, 5469],
      [20, 523_441, 349_912],
      [26, 67_108_863, 0],
      [26, 12_345_678, 55_555_555],
    ] as const) {
      expect(tileFromId(tileId(z, x, y))).toEqual({ z, x, y });
    }
  });

  it('keeps neighbours on the curve next to each other on the ground', () => {
    for (let id = tileId(6, 0, 0); id < tileId(6, 0, 0) + 4095; id++) {
      const a = tileFromId(id);
      const b = tileFromId(id + 1);
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
    }
  });

  it('refuses tiles that do not exist', () => {
    expect(() => tileId(3, 8, 0)).toThrow(RangeError);
    expect(() => tileId(27, 0, 0)).toThrow(RangeError);
    expect(() => tileFromId(-1)).toThrow(RangeError);
  });
});

describe('terrarium heights', () => {
  it('decodes the documented encoding', () => {
    expect(terrariumHeight(128, 0, 0)).toBe(0);
    expect(terrariumHeight(128, 100, 128)).toBe(100.5);
    expect(terrariumHeight(127, 246, 0)).toBe(-10);
    expect(terrariumHeight(162, 144, 0)).toBe(8848);
  });

  it('encodes and decodes a tile', () => {
    const size = 4;
    const rgba = new Uint8ClampedArray(size * size * 4);
    const heights = [
      0, 1.5, -3.25, 250, 886, 1344.75, 4808, 8848, -420, 12, 13, 14, 15, 16, 17, 18,
    ];
    heights.forEach((h, i) => {
      const [r, g, b] = terrariumEncode(h);
      rgba.set([r, g, b, 255], i * 4);
    });
    const tile = decodeTerrarium(rgba, size);
    expect(tile.size).toBe(4);
    expect([...tile.heights]).toEqual(heights);
    expect(() => decodeTerrarium(rgba, 5)).toThrow(RangeError);
  });
});

/** Synthetic elevation tiles: a plane that rises to the east and to the south. */
function planeTiles(size: number, only?: (z: number) => boolean) {
  const calls: string[] = [];
  const plane = (lon: number, lat: number): number => 100 + lon * 1000 - lat * 10;
  return {
    calls,
    plane,
    getTile: (z: number, x: number, y: number): Promise<HeightTile | null> => {
      calls.push(`${z}/${x}/${y}`);
      if (only && !only(z)) return Promise.resolve(null);
      const heights = new Float32Array(size * size);
      for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
          const [lon, lat] = tilePointToLonLat([x + (px + 0.5) / size, y + (py + 0.5) / size], z);
          heights[py * size + px] = plane(lon, lat);
        }
      }
      return Promise.resolve({ size, heights });
    },
  };
}

describe('elevation from tiles', () => {
  const at: LonLat = [-2.16, 51.21];

  it('interpolates the height at a point, across tile edges', async () => {
    const tiles = planeTiles(64);
    const dem = demElevation({ name: 'Test', getTile: tiles.getTile, maxZoom: 12, tileSize: 64 });
    expect(dem.name).toBe('Test');
    expect(await dem.heightAt(at)).toBeCloseTo(tiles.plane(...at), 1);
    // Right on a tile corner: four tiles contribute.
    const corner = tilePointToLonLat([2024, 1367], 12);
    tiles.calls.length = 0;
    expect(await dem.heightAt(corner)).toBeCloseTo(tiles.plane(...corner), 1);
    expect(new Set(tiles.calls).size).toBe(4);
  });

  it('falls back to coarser tiles where the deep ones are missing', async () => {
    const tiles = planeTiles(64, (z) => z <= 10);
    const dem = demElevation({ name: 'Test', getTile: tiles.getTile, maxZoom: 12, tileSize: 64 });
    expect(await dem.heightAt(at)).toBeCloseTo(tiles.plane(...at), 0);
    const none = demElevation({
      name: 'Test',
      getTile: () => Promise.resolve(null),
      maxZoom: 12,
    });
    expect(await none.heightAt(at)).toBeNull();
  });

  it('uses deeper tiles when the zoom a spacing calls for is missing', async () => {
    // Only zoom 12 is held; a coarse profile would ask for zoom 8 or so.
    const tiles = planeTiles(64, (z) => z === 12);
    const dem = demElevation({ name: 'Test', getTile: tiles.getTile, maxZoom: 12, tileSize: 64 });
    const heights = await dem.heightsAt([at, [-2.1, 51.21]], 2000);
    expect(heights[0]).toBeCloseTo(tiles.plane(...at), 0);
    expect(heights[1]).toBeCloseTo(tiles.plane(-2.1, 51.21), 0);
  });

  it('samples along a line at a chosen spacing', async () => {
    const tiles = planeTiles(64);
    const dem = demElevation({ name: 'Test', getTile: tiles.getTile, maxZoom: 12, tileSize: 64 });
    const line: LonLat[] = [at, [-2.1, 51.21], [-2.1, 51.25]];
    const profile = await dem.profile(line, { step: 500 });
    const total = distance(line[0]!, line[1]!) + distance(line[1]!, line[2]!);
    expect(profile[0]!.distance).toBe(0);
    expect(profile[profile.length - 1]!.distance).toBeCloseTo(total, 6);
    expect(profile.length).toBeGreaterThan(total / 500);
    for (let i = 1; i < profile.length; i++) {
      const gap = profile[i]!.distance - profile[i - 1]!.distance;
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThanOrEqual(500.001);
    }
    // The corner of the line is one of the samples.
    expect(profile.some((s) => s.at[0] === -2.1 && s.at[1] === 51.21)).toBe(true);
    for (const s of profile) expect(s.height).toBeCloseTo(tiles.plane(...s.at), 0);
    expect(await dem.profile(line, { samples: 5 })).toHaveLength(6);
    expect(await dem.profile([])).toEqual([]);
  });

  it('fetches a height grid for a box, at a zoom that suits the spacing', async () => {
    const tiles = planeTiles(64);
    const dem = demElevation({ name: 'Test', getTile: tiles.getTile, maxZoom: 12, tileSize: 64 });
    const bounds: [number, number, number, number] = [-2.2, 51.18, -2.1, 51.24];
    const grid = await dem.grid(bounds, { cols: 5, rows: 4 });
    expect(grid.cols).toBe(5);
    expect(grid.rows).toBe(4);
    expect(grid.heights).toHaveLength(20);
    expect(grid.heights[0]).toBeCloseTo(tiles.plane(-2.2, 51.24), 0);
    expect(grid.heights[19]).toBeCloseTo(tiles.plane(-2.1, 51.18), 0);
    // Samples about 1.7 km apart do not need zoom 12 tiles.
    expect(tiles.calls.every((c) => Number(c.split('/')[0]) < 12)).toBe(true);
    const fine = await dem.grid(bounds, { resolution: 1000 });
    expect(fine.cols).toBe(8);
    expect(fine.rows).toBe(8);
    const empty = await demElevation({
      name: 'None',
      getTile: () => Promise.resolve(null),
      maxZoom: 12,
    }).grid(bounds, { cols: 2, rows: 2 });
    expect([...empty.heights].every(Number.isNaN)).toBe(true);
  });

  it('reports its resolution', () => {
    const dem = demElevation({ name: 'T', getTile: () => Promise.resolve(null), maxZoom: 12 });
    expect(dem.resolutionAt(0)).toBeCloseTo(19.1, 1);
    expect(dem.resolutionAt(51.2)).toBeCloseTo(11.97, 1);
  });
});

describe('Training Area elevation', () => {
  it('answers from the generated terrain and knows where it ends', async () => {
    const service = trainingAreaElevation();
    const [west, south, east, north] = trainingAreaBounds();
    const mid: LonLat = [(west + east) / 2, (south + north) / 2];
    expect(await service.heightAt(mid)).toBe(trainingAreaHeight(mid));
    expect(await service.heightAt([1, 1])).toBeNull();
    const profile = await service.profile(
      [
        [west, mid[1]],
        [east, mid[1]],
      ],
      { samples: 11 },
    );
    expect(profile).toHaveLength(11);
    expect(profile.every((s) => typeof s.height === 'number')).toBe(true);
    const grid = await service.grid([west, south, east, north], { cols: 11, rows: 8 });
    expect(grid.heights).toHaveLength(88);
    expect([...grid.heights].some(Number.isNaN)).toBe(false);
  });
});

describe('line positions and the cache', () => {
  it('never returns more samples than the limit', () => {
    const line: LonLat[] = [
      [0, 0],
      [1, 0],
    ];
    expect(linePositions(line, 1, 100).length).toBeLessThanOrEqual(100);
    expect(linePositions(line, 0)).toHaveLength(2);
    expect(linePositions([[3, 4]], 10)).toEqual([{ at: [3, 4], distance: 0 }]);
  });

  it('drops the least recently used entry', () => {
    const cache = createLru<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get('a')).toBe(1);
    cache.set('c', 3);
    expect(cache.has('b')).toBe(false);
    expect(cache.has('a')).toBe(true);
    expect(cache.size).toBe(2);
    cache.delete('a');
    cache.clear();
    expect(cache.size).toBe(0);
  });
});
