// The flat editor uses immutable Mercator snapshots. In 3D MapLibre knows the
// perspective and elevation of each anchor, including newly loaded terrain tiles.
import { LngLat } from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Projection } from '../overlay/index.js';
import { mercatorProjection } from '../overlay/index.js';

/** The projection of a MapLibre map as it is at this moment. */
export function maplibreProjection(map: MapLibreMap): Projection {
  const container = map.getContainer();
  const centre = map.getCenter();
  const flat = mercatorProjection(
    { centre: [centre.lng, centre.lat], zoom: map.getZoom() },
    container.clientWidth,
    container.clientHeight,
  );
  if (!map.getPitch()) return flat;
  return {
    ...flat,
    project(at) {
      const point = map.project([at[0], at[1]]);
      return [point.x, point.y];
    },
    unproject(at) {
      const point = map.unproject([at[0], at[1]]);
      return [point.lng, point.lat];
    },
    perspectiveZoom(at, zoom) {
      const anchorScreenPoint: [number, number] = [at[0], at[1]];
      const options = map.calculateAnchoredCameraOptions({
        anchorLocation: map.unproject(anchorScreenPoint),
        anchorScreenPoint,
        zoom,
      });
      const next = LngLat.convert(options.center ?? centre);
      return { centre: [next.lng, next.lat], zoom: options.zoom ?? zoom };
    },
  };
}
