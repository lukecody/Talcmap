// The small part of GeoJSON (RFC 7946) that Talcmap writes. Coordinates are `[lon, lat]`.

/** A GeoJSON geometry of one of the kinds Talcmap writes. */
export type GeoJsonGeometry =
  | { type: 'Point'; coordinates: number[] }
  | { type: 'LineString'; coordinates: number[][] }
  | { type: 'MultiLineString'; coordinates: number[][][] }
  | { type: 'Polygon'; coordinates: number[][][] };

/** A GeoJSON feature: one geometry and its properties. */
export interface GeoJsonFeature {
  type: 'Feature';
  /** Stable identifier, when the feature has one. */
  id?: string;
  geometry: GeoJsonGeometry;
  properties: Record<string, unknown>;
}

/** A GeoJSON feature collection. `name` is a common extra that GIS tools show as the layer name. */
export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  name?: string;
  features: GeoJsonFeature[];
}

/**
 * Makes a GeoJSON polygon ring from a list of positions: closes it (the first position is
 * repeated at the end) and winds it anticlockwise, as RFC 7946 asks of outer rings.
 */
export function geoJsonRing(coords: readonly number[][]): number[][] {
  const ring = coords.map((c) => [...c]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) ring.push([...first]);
  let twiceArea = 0;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!;
    const b = ring[i]!;
    twiceArea += a[0]! * b[1]! - b[0]! * a[1]!;
  }
  return twiceArea < 0 ? ring.reverse() : ring;
}
