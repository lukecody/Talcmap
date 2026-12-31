// Coordinate formatters: how a position is written for the user, and how what they type is read
// back. A basemap names the one it uses (the Training Area's fictional grid now; MGRS and British
// National Grid later). Latitude and longitude is the fallback.

import type { LonLat } from '@talcmap/core';

/** Writes and reads positions in one notation. */
export interface CoordinateFormatter {
  /** Unique id, named by basemaps: `training-area`, `latlon`, later `mgrs`, `bng`. */
  id: string;
  /** Name shown to users, for example `Grid reference`. */
  name: string;
  /** Short word put before a reference in the readout, for example `Grid`. */
  prefix: string;
  /** What the readout shows when there is no position. */
  blank: string;
  /** A position as text. `precision` means what the notation wants: figures for a grid. */
  format(position: Readonly<LonLat>, precision?: number): string;
  /** Reads text the user typed. Null when it is not in this notation. */
  parse(text: string): LonLat | null;
}

const formatters = new Map<string, CoordinateFormatter>();

/** Adds a formatter, or replaces the one with the same id. */
export function registerCoordinateFormatter(formatter: CoordinateFormatter): void {
  formatters.set(formatter.id, formatter);
}

/** The formatter with an id, or latitude and longitude when there is none. */
export function coordinateFormatter(id: string | undefined): CoordinateFormatter {
  return (id && formatters.get(id)) || LAT_LON;
}

/** Every registered formatter. */
export function coordinateFormatters(): CoordinateFormatter[] {
  return [...formatters.values()];
}

/** Decimal degrees, latitude first as people say it: `51.50000, -0.12000`. */
export const LAT_LON: CoordinateFormatter = {
  id: 'latlon',
  name: 'Latitude and longitude',
  prefix: 'Lat, lon',
  blank: '··.····· ··.·····',
  format: (p, precision = 5) => `${p[1].toFixed(precision)}, ${p[0].toFixed(precision)}`,
  parse(text) {
    const m = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (!m) return null;
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
  },
};

registerCoordinateFormatter(LAT_LON);

// A picture with no corner coordinates uses nominal geometry only for drawing.
registerCoordinateFormatter({
  id: 'picture-local',
  name: 'Uncalibrated picture',
  prefix: 'Picture',
  blank: '—',
  format: () => '—',
  parse: () => null,
});
