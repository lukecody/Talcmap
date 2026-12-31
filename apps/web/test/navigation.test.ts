import { describe, it, expect } from 'vitest';
import { distance } from '@talcmap/core';
import { mgrs, bng } from '../src/features/coordinates/notation.js';
import { analyseProfile } from '../src/features/measure/profile.js';
describe('offline coordinates', () => {
  it('matches the London grid and rejects out-of-range references', () => {
    const london = [-0.1276, 51.5072] as const;
    expect(bng.format(london)).toMatch(/^TQ 300\d 803\d/);
    expect(mgrs.format(london)).toMatch(/^30U XC/);
    for (const format of [mgrs, bng]) {
      const at = format.parse(format.format(london));
      expect(at).toBeTruthy();
      expect(distance(at!, london)).toBeLessThan(10);
      expect(format.parse('bad')).toBeNull();
      expect(format.format([0, 89])).toBe('Outside grid');
    }
    expect(bng.parse('TQ 12 123')).toBeNull();
    expect(mgrs.parse('99Z YY 1212')).toBeNull();
  });
  it('round-trips the southern hemisphere', () => {
    const sydney = [151.2093, -33.8688] as const;
    expect(distance(mgrs.parse(mgrs.format(sydney))!, sydney)).toBeLessThan(10);
  });
});
it('reports ascent, obstruction and missing data separately', () => {
  const points = [10, 20, 5].map((height, i) => ({
    height,
    distance: i * 100,
    at: [0, 0] as [number, number],
  }));
  expect(analyseProfile(points)).toMatchObject({
    ascent: 10,
    descent: 15,
    steepest: 0.15,
    firstObstruction: 100,
  });
  expect(analyseProfile([...points, { height: null, distance: 400, at: [0, 0] }])).toBeNull();
});
