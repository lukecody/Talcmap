import { describe, expect, it } from 'vitest';
import type { LonLat, Point } from '../src/index.js';
import {
  DEFAULT_TILE_SIZE,
  EARTH_RADIUS,
  MERCATOR_MAX_LAT,
  MILS_PER_CIRCLE,
  degToMils,
  destination,
  distance,
  formatBearing,
  formatDistance,
  fromLocal,
  initialBearing,
  lonLatToWorldPixel,
  mercatorProject,
  mercatorUnproject,
  metresPerPixel,
  midpoint,
  milsToDeg,
  normaliseBearing,
  offsetLonLat,
  polylineLength,
  roundLonLat,
  spline,
  svgPath,
  toLocal,
  worldPixelToLonLat,
  worldSize,
  wrapLon,
  zoomForMetresPerPixel,
} from '../src/index.js';

const RAD = Math.PI / 180;
const LONDON: LonLat = [-0.1278, 51.5074];
const PARIS: LonLat = [2.3522, 48.8566];
const SYDNEY: LonLat = [151.2093, -33.8688];
const PAIRS: [LonLat, LonLat][] = [
  [LONDON, PARIS],
  [LONDON, SYDNEY],
  [
    [0, 0],
    [0.05, 0.03],
  ],
  [
    [-1.83, 51.18],
    [-1.75, 51.25],
  ],
  [
    [170, -10],
    [-170, 12],
  ],
];

/** Great-circle distance by the spherical law of cosines: an independent check on haversine. */
function cosineDistance(a: LonLat, b: LonLat): number {
  const c =
    Math.sin(a[1] * RAD) * Math.sin(b[1] * RAD) +
    Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.cos((b[0] - a[0]) * RAD);
  return EARTH_RADIUS * Math.acos(Math.max(-1, Math.min(1, c)));
}

describe('sphere', () => {
  it('measures known arcs exactly', () => {
    expect(distance([0, 0], [1, 0])).toBeCloseTo((2 * Math.PI * EARTH_RADIUS) / 360, 6);
    expect(distance([0, 0], [0, 90])).toBeCloseTo((Math.PI * EARTH_RADIUS) / 2, 6);
    expect(distance([0, 0], [180, 0])).toBeCloseTo(Math.PI * EARTH_RADIUS, 4);
    expect(distance(LONDON, LONDON)).toBe(0);
  });

  it('agrees with the law of cosines, and is symmetric', () => {
    for (const [a, b] of PAIRS) {
      const d = distance(a, b);
      expect(Math.abs(d - cosineDistance(a, b)) / d).toBeLessThan(1e-6);
      expect(distance(b, a)).toBeCloseTo(d, 6);
    }
    // London to Paris is about 344 km.
    expect(distance(LONDON, PARIS) / 1000).toBeGreaterThan(343);
    expect(distance(LONDON, PARIS) / 1000).toBeLessThan(345);
  });

  it('gives initial bearings clockwise from north', () => {
    expect(initialBearing([0, 0], [0, 1])).toBeCloseTo(0, 9);
    expect(initialBearing([0, 0], [1, 0])).toBeCloseTo(90, 9);
    expect(initialBearing([0, 0], [0, -1])).toBeCloseTo(180, 9);
    expect(initialBearing([0, 0], [-1, 0])).toBeCloseTo(270, 9);
    expect(initialBearing(LONDON, LONDON)).toBe(0);
    // Paris is south-east of London.
    const b = initialBearing(LONDON, PARIS);
    expect(b).toBeGreaterThan(140);
    expect(b).toBeLessThan(160);
    // Across the date line the short way is east.
    expect(initialBearing([179, 0], [-179, 0])).toBeCloseTo(90, 9);
  });

  it('round-trips distance and bearing through destination', () => {
    for (const [a, b] of PAIRS) {
      const there = destination(a, initialBearing(a, b), distance(a, b));
      expect(distance(there, b)).toBeLessThan(0.001);
    }
    const p = destination(LONDON, 37, 12345);
    expect(distance(LONDON, p)).toBeCloseTo(12345, 4);
    expect(initialBearing(LONDON, p)).toBeCloseTo(37, 6);
    expect(destination([0, 0], 90, (2 * Math.PI * EARTH_RADIUS) / 360)[0]).toBeCloseTo(1, 9);
    // Longitudes stay in range when crossing the date line.
    const over = destination([179.9, 0], 90, 50000);
    expect(over[0]).toBeLessThan(-179);
  });

  it('finds the midpoint on the great circle', () => {
    for (const [a, b] of PAIRS) {
      const m = midpoint(a, b);
      const d = distance(a, b);
      expect(distance(a, m)).toBeCloseTo(d / 2, 3);
      expect(distance(m, b)).toBeCloseTo(d / 2, 3);
    }
    expect(midpoint([0, 0], [10, 0])[0]).toBeCloseTo(5, 9);
    const dateline = midpoint([170, 0], [-170, 0]);
    expect(Math.abs(dateline[0])).toBeCloseTo(180, 9);
  });

  it('adds up polyline lengths', () => {
    expect(polylineLength([])).toBe(0);
    expect(polylineLength([LONDON])).toBe(0);
    expect(polylineLength([LONDON, PARIS, SYDNEY])).toBeCloseTo(
      distance(LONDON, PARIS) + distance(PARIS, SYDNEY),
      6,
    );
  });

  it('stays within the stated accuracy of the WGS84 ellipsoid', () => {
    // Radii of curvature of the ellipsoid: M along the meridian, N across it.
    const a = 6378137;
    const e2 = 0.00669437999014;
    const M = (lat: number): number => (a * (1 - e2)) / (1 - e2 * Math.sin(lat * RAD) ** 2) ** 1.5;
    const N = (lat: number): number => a / Math.sqrt(1 - e2 * Math.sin(lat * RAD) ** 2);
    let worst = 0;
    for (let lat = 0; lat <= 90; lat += 1) {
      worst = Math.max(
        worst,
        Math.abs(EARTH_RADIUS / M(lat) - 1),
        Math.abs(EARTH_RADIUS / N(lat) - 1),
      );
    }
    expect(worst).toBeLessThan(0.007);
    expect(Math.abs(EARTH_RADIUS / M(0) - 1)).toBeGreaterThan(0.006);
    expect(Math.abs(EARTH_RADIUS / M(90) - 1)).toBeLessThan(0.0035);
    for (let lat = 49; lat <= 61; lat += 1) {
      expect(Math.abs(EARTH_RADIUS / M(lat) - 1)).toBeLessThan(0.003);
      expect(Math.abs(EARTH_RADIUS / N(lat) - 1)).toBeLessThan(0.003);
    }
  });

  it('wraps longitudes and rounds positions', () => {
    expect(wrapLon(190)).toBe(-170);
    expect(wrapLon(-190)).toBe(170);
    expect(wrapLon(180)).toBe(-180);
    expect(wrapLon(0)).toBe(0);
    expect(roundLonLat([1.23456789012, -51.98765432198])).toEqual([1.2345679, -51.9876543]);
    expect(roundLonLat([1.23456789, 2.3456789], 3)).toEqual([1.235, 2.346]);
    expect(Object.is(roundLonLat([-1e-12, 0])[0], 0)).toBe(true);
  });
});

describe('local tangent plane', () => {
  const origin: LonLat = [-1.8, 51.2];

  it('round-trips metres and positions', () => {
    for (const en of [
      [0, 0],
      [1000, 0],
      [0, 1000],
      [-2500.5, 7300.25],
    ] as Point[]) {
      const back = toLocal(origin, fromLocal(origin, en));
      expect(back[0]).toBeCloseTo(en[0], 6);
      expect(back[1]).toBeCloseTo(en[1], 6);
    }
    const p: LonLat = [-1.75, 51.23];
    const again = fromLocal(origin, toLocal(origin, p));
    expect(again[0]).toBeCloseTo(p[0], 12);
    expect(again[1]).toBeCloseTo(p[1], 12);
  });

  it('matches great-circle distance and bearing near the origin', () => {
    const east = fromLocal(origin, [1000, 0]);
    const north = fromLocal(origin, [0, 1000]);
    expect(distance(origin, east)).toBeCloseTo(1000, 2);
    expect(distance(origin, north)).toBeCloseTo(1000, 6);
    expect(initialBearing(origin, north)).toBeCloseTo(0, 6);
    expect(initialBearing(origin, east)).toBeCloseTo(90, 1);
    const ne = fromLocal(origin, [3000, 4000]);
    expect(Math.abs(distance(origin, ne) - 5000) / 5000).toBeLessThan(0.001);
  });

  it('stays within the stated error away from the origin', () => {
    // 10 km north of an origin at 52 N, an east-west kilometre is out by about 0.2 %.
    const o: LonLat = [0, 52];
    const a = fromLocal(o, [0, 10000]);
    const b = fromLocal(o, [1000, 10000]);
    const error = Math.abs(distance(a, b) - 1000) / 1000;
    expect(error).toBeGreaterThan(0.001);
    expect(error).toBeLessThan(0.003);
  });

  it('offsets a position by metres', () => {
    const p = offsetLonLat(origin, 260, -160);
    const [e, n] = toLocal(origin, p);
    expect(e).toBeCloseTo(260, 6);
    expect(n).toBeCloseTo(-160, 6);
  });
});

describe('web mercator', () => {
  const half = Math.PI * EARTH_RADIUS;

  it('projects the corners of the world', () => {
    expect(mercatorProject([0, 0])).toEqual([0, 0]);
    expect(mercatorProject([180, 0])[0]).toBeCloseTo(half, 6);
    expect(half).toBeCloseTo(20037508.342789244, 6);
    expect(mercatorProject([0, MERCATOR_MAX_LAT])[1]).toBeCloseTo(half, 3);
    expect(mercatorProject([0, 89.9])[1]).toBeCloseTo(half, 3);
    expect(mercatorProject([0, -90])[1]).toBeCloseTo(-half, 3);
  });

  it('round-trips positions', () => {
    for (const p of [LONDON, PARIS, SYDNEY, [0, 0], [-179.5, -84], [0.0898, 0.0629]] as LonLat[]) {
      const back = mercatorUnproject(mercatorProject(p));
      expect(back[0]).toBeCloseTo(p[0], 10);
      expect(back[1]).toBeCloseTo(p[1], 10);
      const viaPixels = worldPixelToLonLat(lonLatToWorldPixel(p, 12.5), 12.5);
      expect(viaPixels[0]).toBeCloseTo(p[0], 9);
      expect(viaPixels[1]).toBeCloseTo(p[1], 9);
    }
  });

  it('puts world pixels the right way up', () => {
    expect(worldSize(0)).toBe(DEFAULT_TILE_SIZE);
    expect(worldSize(3, 256)).toBe(2048);
    const size = worldSize(4);
    const nw = lonLatToWorldPixel([-180, MERCATOR_MAX_LAT], 4);
    expect(nw[0]).toBeCloseTo(0, 6);
    expect(nw[1]).toBeCloseTo(0, 4);
    expect(lonLatToWorldPixel([0, 0], 4)).toEqual([size / 2, size / 2]);
    const se = lonLatToWorldPixel([180, -MERCATOR_MAX_LAT], 4);
    expect(se[0]).toBeCloseTo(size, 6);
    expect(se[1]).toBeCloseTo(size, 4);
    // North is up: a point further north has a smaller y.
    expect(lonLatToWorldPixel(LONDON, 4)[1]).toBeLessThan(lonLatToWorldPixel(PARIS, 4)[1]);
  });

  it('knows the ground size of a pixel', () => {
    expect(metresPerPixel(0, 0, 256)).toBeCloseTo(156543.03392804097, 6);
    expect(metresPerPixel(0, 0)).toBeCloseTo(78271.51696402048, 6);
    expect(metresPerPixel(60, 10)).toBeCloseTo(metresPerPixel(0, 10) / 2, 6);
    expect(metresPerPixel(0, 11)).toBeCloseTo(metresPerPixel(0, 10) / 2, 9);
    // It agrees with measuring one pixel on the sphere.
    const z = 15;
    const a = worldPixelToLonLat([1000, 2000], z);
    const b = worldPixelToLonLat([1001, 2000], z);
    expect(distance(a, b) / metresPerPixel(a[1], z)).toBeCloseTo(1, 6);
    for (const [lat, mpp] of [
      [0, 10],
      [51.5, 2.5],
      [-33, 400],
    ] as [number, number][]) {
      expect(metresPerPixel(lat, zoomForMetresPerPixel(lat, mpp))).toBeCloseTo(mpp, 9);
    }
  });
});

describe('angles and text', () => {
  it('converts degrees and mils', () => {
    expect(MILS_PER_CIRCLE).toBe(6400);
    expect(degToMils(360)).toBe(6400);
    expect(degToMils(90)).toBe(1600);
    expect(degToMils(5.625)).toBe(100);
    expect(milsToDeg(3200)).toBe(180);
    for (const d of [0, 1, 37.5, 123.456, 359.99])
      expect(milsToDeg(degToMils(d))).toBeCloseTo(d, 12);
  });

  it('normalises bearings', () => {
    expect(normaliseBearing(-90)).toBe(270);
    expect(normaliseBearing(360)).toBe(0);
    expect(normaliseBearing(725)).toBe(5);
    expect(Object.is(normaliseBearing(-0), 0)).toBe(true);
  });

  it('formats distances and bearings as the prototype did', () => {
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(999.4)).toBe('999 m');
    expect(formatDistance(1000)).toBe('1.00 km');
    expect(formatDistance(12340)).toBe('12.34 km');
    expect(formatBearing(0)).toBe('000° · 0000 mils');
    expect(formatBearing(45)).toBe('045° · 0800 mils');
    expect(formatBearing(270)).toBe('270° · 4800 mils');
    expect(formatBearing(359.7)).toBe('000° · 6395 mils');
    expect(formatBearing(359.99)).toBe('000° · 0000 mils');
    expect(formatBearing(-90)).toBe('270° · 4800 mils');
  });
});

describe('curves', () => {
  const pts: Point[] = [
    [0, 0],
    [100, 50],
    [200, 0],
    [300, 80],
  ];

  it('passes through every control point', () => {
    const open = spline(pts, false, 8);
    expect(open).toHaveLength(3 * 8 + 1);
    pts.forEach((p, i) => expect(open[i * 8]).toEqual(p));
    const closed = spline(pts, true, 5);
    expect(closed).toHaveLength(4 * 5);
    pts.forEach((p, i) => expect(closed[i * 5]).toEqual(p));
  });

  it('is smooth: samples between two points stay near them', () => {
    const open = spline(pts, false, 8);
    for (const p of open.slice(8, 17)) {
      expect(p[0]).toBeGreaterThanOrEqual(100);
      expect(p[0]).toBeLessThanOrEqual(200);
      expect(p[1]).toBeGreaterThan(-20);
      expect(p[1]).toBeLessThan(70);
    }
  });

  it("copies short inputs and never returns the caller's arrays", () => {
    const two: Point[] = [
      [1, 2],
      [3, 4],
    ];
    const out = spline(two);
    expect(out).toEqual(two);
    expect(out).not.toBe(two);
    expect(out[0]).not.toBe(two[0]);
    expect(spline([])).toEqual([]);
    const open = spline(pts);
    expect(open[open.length - 1]).not.toBe(pts[3]);
  });

  it('works on any plane, including lon/lat-sized numbers', () => {
    const small = spline(
      pts.map(([x, y]) => [x / 1e5, y / 1e5] as Point),
      false,
      8,
    );
    const big = spline(pts, false, 8);
    small.forEach((p, i) => {
      expect(p[0] * 1e5).toBeCloseTo(big[i]![0], 8);
      expect(p[1] * 1e5).toBeCloseTo(big[i]![1], 8);
    });
  });

  it('writes SVG path data', () => {
    expect(
      svgPath([
        [0, 0],
        [10.4, 5.5],
        [20, 0],
      ]),
    ).toBe('M0 0L10 6L20 0');
    expect(
      svgPath(
        [
          [0, 0],
          [10, 5],
        ],
        true,
      ),
    ).toBe('M0 0L10 5Z');
    expect(svgPath([[1.234, 5.678]], false, 2)).toBe('M1.23 5.68');
    expect(svgPath([[-0.2, -0.4]])).toBe('M0 0');
    expect(svgPath([[-2.5, 2.5]])).toBe('M-2 3');
  });
});
