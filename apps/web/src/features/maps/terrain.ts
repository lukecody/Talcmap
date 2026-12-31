import { effect } from '@preact/signals';
import type { Map as TerrainMap, StyleSpecification } from 'maplibre-gl';
import { board } from '../../state/board.js';
import { setting, setSetting } from '../../state/settings.js';
import { framing } from './state.js';

export const views = [
  { label: 'Gentle', pitch: 30 },
  { label: 'Balanced', pitch: 48 },
  { label: 'Steep', pitch: 60 },
];
const key = () => 'map.terrain.' + board.value.id;
export function in3D(): boolean {
  return !!setting<boolean>(key()).value;
}
export function toggleTerrain(): void {
  setSetting(key(), !in3D());
}
export function tilt() {
  const pitch = setting<number>('map.terrainTilt').value;
  return views.find((v) => v.pitch === pitch) ?? views[1]!;
}

// Download bounds are a rectangle in 2D. Temporarily flatten the view when framing.
// A separate elevation source keeps the topographic hillshade at its own resolution.
export function attachTerrain(map: TerrainMap, style: StyleSpecification, sync: () => void) {
  const dem = style.sources.dem;
  if (dem?.type !== 'raster-dem') return () => {};
  let dispose: (() => void) | undefined;
  const ready = () => {
    dispose = effect(() => {
      const pitch = in3D() && !framing.value ? tilt().pitch : 0;
      if (pitch && !map.getTerrain()) {
        if (!map.getSource('terrain-3d')) map.addSource('terrain-3d', structuredClone(dem));
        map.setTerrain({ source: 'terrain-3d', exaggeration: 1 });
      } else if (!pitch && map.getTerrain()) {
        map.setTerrain(null);
        map.removeSource('terrain-3d');
      }
      if (map.getPitch() !== pitch) map.setPitch(pitch);
    });
  };
  const settled = () => {
    if (map.getTerrain()) sync();
  };
  map.once('style.load', ready);
  map.on('idle', settled);
  return () => {
    map.off('style.load', ready);
    map.off('idle', settled);
    dispose?.();
  };
}
