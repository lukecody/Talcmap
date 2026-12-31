import type { ProfileSample } from '@talcmap/core';

/** A straight sight line between points 1.7 m above the sampled terrain. */
export function analyseProfile(samples: ProfileSample[]) {
  if (samples.length < 2 || samples.some((s) => s.height === null || !Number.isFinite(s.height)))
    return null;
  const end = samples.at(-1)!;
  if (end.distance <= 0) return null;
  let ascent = 0,
    descent = 0,
    steepest = 0;
  let firstObstruction: number | null = null;
  const heights = samples.map((s) => s.height!);
  const low = Math.min(...heights),
    high = Math.max(...heights);
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i]!,
      prev = samples[i - 1]!;
    const change = s.height! - prev.height!;
    ascent += Math.max(0, change);
    descent += Math.max(0, -change);
    if (s.distance > prev.distance)
      steepest = Math.max(steepest, Math.abs(change) / (s.distance - prev.distance));
    const line = heights[0]! + 1.7 + ((end.height! - heights[0]!) * s.distance) / end.distance;
    if (firstObstruction === null && s.height! >= line) firstObstruction = s.distance;
  }
  return { low, high, ascent, descent, steepest, firstObstruction };
}
