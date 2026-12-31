// The elevation service: one way to ask "how high is the ground" whatever the map is. Profiles,
// line of sight, slope and route timings all build on these three questions: the height at a
// point, heights along a line, and a grid of heights over a box. Two implementations are made
// here: one over decoded elevation tiles (the real world) and one over the Training Area.

import { inTrainingArea, trainingAreaHeight } from '../basemaps/training-area.js';
import { metresPerPixel, zoomForMetresPerPixel } from '../geo/mercator.js';
import { destination, distance, initialBearing } from '../geo/sphere.js';
import type { Bounds, LonLat } from '../geo/types.js';
import type { HeightTile } from './terrarium.js';
import { lonLatToTilePoint } from './tiles.js';

/** One point of a profile along a line. */
export interface ProfileSample {
  /** Where the sample is. */
  at: LonLat;
  /** Distance along the line from its start, in metres. */
  distance: number;
  /** Ground height in metres, or null where there is no elevation data. */
  height: number | null;
}

/** Heights on a regular grid over a box. */
export interface HeightGrid {
  /** The ground covered, as `[west, south, east, north]`. The outer samples lie on its edges. */
  bounds: Bounds;
  /** Samples from west to east. */
  cols: number;
  /** Samples from north to south. */
  rows: number;
  /** Heights in metres, row by row from the north-west corner. `NaN` where there is no data. */
  heights: Float32Array;
}

/** How to space the samples of a profile. Give one; `step` wins when both are given. */
export interface ProfileOptions {
  /** Metres between samples. The data's own resolution when absent. */
  step?: number;
  /** A fixed number of samples, evenly spaced, ends included. */
  samples?: number;
}

/** The size of a height grid: a sample count each way, or a ground spacing in metres. */
export type GridSize = { cols: number; rows: number } | { resolution: number };

/** Answers questions about the height of the ground. Every method is asynchronous. */
export interface ElevationService {
  /** Where the heights come from, for example `Mapterhorn` or `Training Area`. */
  readonly name: string;
  /** The finest ground spacing of the data at a latitude, in metres. */
  resolutionAt(lat: number): number;
  /** The ground height at a position in metres, or null where there is no data. */
  heightAt(p: Readonly<LonLat>): Promise<number | null>;
  /**
   * Heights at several positions at once. `spacing` is the ground spacing the caller cares about
   * in metres; coarser data is used when that is enough.
   */
  heightsAt(points: readonly Readonly<LonLat>[], spacing?: number): Promise<(number | null)[]>;
  /** Heights along a line: every vertex, and samples between them. */
  profile(line: readonly Readonly<LonLat>[], options?: ProfileOptions): Promise<ProfileSample[]>;
  /** A grid of heights over a box. */
  grid(bounds: Readonly<Bounds>, size: GridSize): Promise<HeightGrid>;
}

/** The most samples a profile or one side of a grid will hold. */
export const MAX_ELEVATION_SAMPLES = 4096;

/**
 * The positions a profile samples: each vertex of the line and points between them no more than
 * `step` metres apart, with the distance of each from the start.
 */
export function linePositions(
  line: readonly Readonly<LonLat>[],
  step: number,
  limit = MAX_ELEVATION_SAMPLES,
): { at: LonLat; distance: number }[] {
  const out: { at: LonLat; distance: number }[] = [];
  if (!line.length) return out;
  let total = 0;
  for (let i = 1; i < line.length; i++) total += distance(line[i - 1]!, line[i]!);
  // Never let a long line with a fine step run past the limit.
  const spacing = Math.max(step > 0 ? step : total, total / Math.max(1, limit - line.length));
  let along = 0;
  out.push({ at: [line[0]![0], line[0]![1]], distance: 0 });
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const leg = distance(a, b);
    if (leg > 0) {
      const parts = Math.max(1, Math.ceil(leg / spacing - 1e-9));
      const bearing = initialBearing(a, b);
      for (let k = 1; k < parts; k++) {
        const d = (leg * k) / parts;
        out.push({ at: destination(a, bearing, d), distance: along + d });
      }
    }
    along += leg;
    out.push({ at: [b[0], b[1]], distance: along });
  }
  return out;
}

/** What {@link elevationFromSampler} is built on. */
export interface ElevationSampler {
  /** Name of the data. */
  name: string;
  /** Finest ground spacing at a latitude, in metres. */
  resolutionAt(lat: number): number;
  /** Heights at positions; `spacing` is the ground spacing wanted, in metres. */
  sample(points: readonly Readonly<LonLat>[], spacing?: number): Promise<(number | null)[]>;
}

/** Builds the whole service from one function that samples heights at positions. */
export function elevationFromSampler(sampler: ElevationSampler): ElevationService {
  const service: ElevationService = {
    name: sampler.name,
    resolutionAt: (lat) => sampler.resolutionAt(lat),
    async heightAt(p) {
      return (await sampler.sample([p]))[0] ?? null;
    },
    heightsAt: (points, spacing) => sampler.sample(points, spacing),
    async profile(line, options = {}) {
      if (!line.length) return [];
      let total = 0;
      for (let i = 1; i < line.length; i++) total += distance(line[i - 1]!, line[i]!);
      const count = options.samples
        ? Math.max(2, Math.min(MAX_ELEVATION_SAMPLES, options.samples))
        : 0;
      const step =
        options.step && options.step > 0
          ? options.step
          : count
            ? total / (count - 1)
            : sampler.resolutionAt(line[0]![1]);
      const positions = linePositions(line, step);
      const heights = await sampler.sample(
        positions.map((p) => p.at),
        step,
      );
      return positions.map((p, i) => ({ ...p, height: heights[i] ?? null }));
    },
    async grid(bounds, size) {
      const [west, south, east, north] = bounds;
      const midLat = (south + north) / 2;
      const widthM = distance([west, midLat], [east, midLat]);
      const heightM = distance([west, south], [west, north]);
      const clamp = (n: number): number =>
        Math.max(2, Math.min(MAX_ELEVATION_SAMPLES, Math.round(n)));
      const cols = 'cols' in size ? clamp(size.cols) : clamp(widthM / size.resolution + 1);
      const rows = 'rows' in size ? clamp(size.rows) : clamp(heightM / size.resolution + 1);
      const points: LonLat[] = new Array<LonLat>(cols * rows);
      for (let r = 0; r < rows; r++) {
        const lat = north - ((north - south) * r) / (rows - 1);
        for (let c = 0; c < cols; c++) {
          points[r * cols + c] = [west + ((east - west) * c) / (cols - 1), lat];
        }
      }
      const spacing = Math.min(widthM / (cols - 1), heightM / (rows - 1));
      const values = await sampler.sample(points, spacing);
      const heights = new Float32Array(cols * rows);
      for (let i = 0; i < heights.length; i++) heights[i] = values[i] ?? NaN;
      return { bounds: [west, south, east, north], cols, rows, heights };
    },
  };
  return service;
}

/** Options for {@link demElevation}. */
export interface DemElevationOptions {
  /** Name of the data. */
  name: string;
  /**
   * Supplies a decoded elevation tile, or null when there is none. Called at most once per tile
   * per request; cache behind it (see `createLru`).
   */
  getTile: (z: number, x: number, y: number) => Promise<HeightTile | null>;
  /** Deepest zoom the tiles go to. */
  maxZoom: number;
  /** Shallowest zoom to fall back to where deeper tiles are missing. 0 when absent. */
  minZoom?: number;
  /** How many zoom levels down to look when a tile is missing. 3 when absent. */
  fallbackLevels?: number;
  /** Pixels along one side of a tile, used to choose a zoom for a spacing. 512 when absent. */
  tileSize?: number;
}

/**
 * An elevation service over a pyramid of decoded elevation tiles. Heights are interpolated
 * between the four nearest pixels, across tile edges. Where a tile is missing the next zoom
 * levels down are tried, so a region pack with coarser data still answers.
 */
export function demElevation(options: DemElevationOptions): ElevationService {
  const tileSize = options.tileSize ?? 512;
  const minZoom = options.minZoom ?? 0;
  const fallback = options.fallbackLevels ?? 3;

  /** Samples at one zoom level. Positions whose own tile is missing come back as undefined. */
  async function sampleAt(
    points: readonly Readonly<LonLat>[],
    indexes: readonly number[],
    z: number,
    out: (number | null)[],
  ): Promise<number[]> {
    const n = 2 ** z;
    const wanted = new Map<string, Promise<HeightTile | null>>();
    const want = (x: number, y: number): void => {
      const key = `${x}/${y}`;
      if (!wanted.has(key))
        wanted.set(
          key,
          options.getTile(z, x, y).catch(() => null),
        );
    };
    const tp = indexes.map((i) => lonLatToTilePoint(points[i]!, z));
    for (const [tx, ty] of tp) {
      want(
        Math.min(n - 1, Math.max(0, Math.floor(tx))),
        Math.min(n - 1, Math.max(0, Math.floor(ty))),
      );
    }
    const own = new Map<string, HeightTile | null>();
    await Promise.all([...wanted].map(async ([key, tile]) => own.set(key, await tile)));
    // Neighbouring tiles are needed only for samples within half a pixel of a tile edge.
    const edge = new Map<string, Promise<HeightTile | null>>();
    const pixel = (tx: number, ty: number, size: number): [number, number] => [
      tx * size - 0.5,
      ty * size - 0.5,
    ];
    for (const [tx, ty] of tp) {
      const bx = Math.min(n - 1, Math.max(0, Math.floor(tx)));
      const by = Math.min(n - 1, Math.max(0, Math.floor(ty)));
      const base = own.get(`${bx}/${by}`);
      if (!base) continue;
      const [gx, gy] = pixel(tx, ty, base.size);
      for (const ix of [Math.floor(gx), Math.floor(gx) + 1]) {
        for (const iy of [Math.floor(gy), Math.floor(gy) + 1]) {
          const x = ((Math.floor(ix / base.size) % n) + n) % n;
          const y = Math.floor(iy / base.size);
          if (y < 0 || y >= n) continue;
          const key = `${x}/${y}`;
          if (!own.has(key) && !edge.has(key))
            edge.set(
              key,
              options.getTile(z, x, y).catch(() => null),
            );
        }
      }
    }
    await Promise.all([...edge].map(async ([key, tile]) => own.set(key, await tile)));

    const missing: number[] = [];
    indexes.forEach((index, k) => {
      const [tx, ty] = tp[k]!;
      const bx = Math.min(n - 1, Math.max(0, Math.floor(tx)));
      const by = Math.min(n - 1, Math.max(0, Math.floor(ty)));
      const base = own.get(`${bx}/${by}`);
      if (!base) {
        missing.push(index);
        return;
      }
      const size = base.size;
      const [gx, gy] = pixel(tx, ty, size);
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const fx = gx - x0;
      const fy = gy - y0;
      let sum = 0;
      let weight = 0;
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const w = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy);
          if (w <= 0) continue;
          const ix = x0 + dx;
          const iy = Math.min(n * size - 1, Math.max(0, y0 + dy));
          const tileX = ((Math.floor(ix / size) % n) + n) % n;
          const tile = own.get(`${tileX}/${Math.floor(iy / size)}`);
          if (!tile || tile.size !== size) continue;
          const px = ((ix % size) + size) % size;
          const h = tile.heights[(iy % size) * size + px];
          if (h === undefined || Number.isNaN(h)) continue;
          sum += h * w;
          weight += w;
        }
      }
      if (weight > 0) out[index] = sum / weight;
      else missing.push(index);
    });
    return missing;
  }

  return elevationFromSampler({
    name: options.name,
    resolutionAt: (lat) => metresPerPixel(lat, options.maxZoom, tileSize),
    async sample(points, spacing) {
      const out: (number | null)[] = new Array<number | null>(points.length).fill(null);
      if (!points.length) return out;
      const lat = points[0]![1];
      const wanted =
        spacing && spacing > 0
          ? Math.ceil(zoomForMetresPerPixel(lat, spacing, tileSize) - 1e-9)
          : options.maxZoom;
      const top = Math.max(minZoom, Math.min(options.maxZoom, wanted));
      let todo = points.map((_, i) => i);
      for (let z = top; z >= Math.max(minZoom, top - fallback) && todo.length; z--) {
        todo = await sampleAt(points, todo, z, out);
      }
      // A source that holds only deeper tiles than the spacing called for still has the answer.
      for (let z = top + 1; z <= options.maxZoom && todo.length; z++) {
        todo = await sampleAt(points, todo, z, out);
      }
      return out;
    },
  });
}

/** The Training Area's elevation service: its generated terrain, null outside the area. */
export function trainingAreaElevation(): ElevationService {
  return elevationFromSampler({
    name: 'Training Area',
    // The terrain is a continuous function; ten metres is as fine as its features go.
    resolutionAt: () => 10,
    sample: (points) =>
      Promise.resolve(points.map((p) => (inTrainingArea(p) ? trainingAreaHeight(p) : null))),
  });
}

/** A small least-recently-used cache. */
export interface Lru<K, V> {
  /** The value under a key, marking it as just used. */
  get(key: K): V | undefined;
  /** Stores a value, dropping the least recently used entry when full. */
  set(key: K, value: V): void;
  /** True when the key is held. */
  has(key: K): boolean;
  /** Drops one entry. */
  delete(key: K): void;
  /** Drops everything. */
  clear(): void;
  /** How many entries are held. */
  readonly size: number;
}

/** Makes a least-recently-used cache holding at most `limit` entries. */
export function createLru<K, V>(limit: number): Lru<K, V> {
  const map = new Map<K, V>();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const value = map.get(key) as V;
      map.delete(key);
      map.set(key, value);
      return value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, value);
      while (map.size > Math.max(1, limit)) {
        const oldest = map.keys().next();
        if (oldest.done) break;
        map.delete(oldest.value);
      }
    },
    has: (key) => map.has(key),
    delete: (key) => void map.delete(key),
    clear: () => map.clear(),
    get size() {
      return map.size;
    },
  };
}
