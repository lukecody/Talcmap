/** A WGS84 position as `[longitude, latitude]` in decimal degrees. The order matches GeoJSON. */
export type LonLat = [lon: number, lat: number];

/** A point on a flat plane as `[x, y]`. The unit and axis direction depend on the function. */
export type Point = [x: number, y: number];

/** A bounding box as `[west, south, east, north]` in decimal degrees. */
export type Bounds = [west: number, south: number, east: number, north: number];
