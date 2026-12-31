// Angles and the short text forms shown by the measure tool.

/** NATO mils in a full circle. */
export const MILS_PER_CIRCLE = 6400;

/** Wraps a bearing into the range 0 (inclusive) to 360 (exclusive) degrees. */
export function normaliseBearing(deg: number): number {
  const b = ((deg % 360) + 360) % 360;
  return b === 0 ? 0 : b;
}

/** Converts degrees to NATO mils (6400 in a circle). */
export function degToMils(deg: number): number {
  return (deg * MILS_PER_CIRCLE) / 360;
}

/** Converts NATO mils (6400 in a circle) to degrees. */
export function milsToDeg(mils: number): number {
  return (mils * 360) / MILS_PER_CIRCLE;
}

/** A distance as short text: whole metres under a kilometre, then kilometres to two places. */
export function formatDistance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} km` : `${Math.round(metres)} m`;
}

/** A bearing as short text in degrees and mils, for example `045° · 0800 mils`. */
export function formatBearing(deg: number): string {
  const d = normaliseBearing(deg);
  const mils = Math.round(degToMils(d)) % MILS_PER_CIRCLE;
  return `${String(Math.round(d) % 360).padStart(3, '0')}° · ${String(mils).padStart(4, '0')} mils`;
}
