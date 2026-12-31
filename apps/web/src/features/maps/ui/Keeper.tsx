// Two quiet jobs for real-map boards, done by a widget that draws nothing: remembering where
// the user left the map, and reopening the basemap when the board's map changes (from the Map
// dialog, or by undoing that).

import { effect } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { projection } from '../../../map/view.js';
import { amend, committedBoard } from '../../../state/board.js';
import { brief, screen } from '../../../state/ui.js';
import { basemapKey, reopenBasemap } from '../actions.js';
import { activeMap } from '../provider.js';

/** How long the map must rest before its view is saved, in milliseconds. */
const SETTLE_MS = 700;

/** The headless widget. */
export function Keeper(): null {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stopView = effect(() => {
      const p = projection.value;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (!p || !activeMap.value || brief.value || screen.value !== 'editor') return;
      const centre: [number, number] = [
        Math.round(p.centre[0] * 1e6) / 1e6,
        Math.round(p.centre[1] * 1e6) / 1e6,
      ];
      const zoom = Math.round(p.zoom * 100) / 100;
      timer = setTimeout(() => {
        timer = null;
        if (!activeMap.peek()) return;
        amend((b) => {
          const v = b.view;
          if (v && v.zoom === zoom && v.centre[0] === centre[0] && v.centre[1] === centre[1]) {
            return b;
          }
          return { ...b, view: { centre, zoom } };
        });
      }, SETTLE_MS);
    });
    let seen = '';
    let key = '';
    const stopMap = effect(() => {
      const b = committedBoard.value;
      const next = basemapKey(b.basemap);
      if (b.id !== seen) {
        // A different board: the session has opened its map already.
        seen = b.id;
        key = next;
        return;
      }
      if (next === key) return;
      key = next;
      void reopenBasemap();
    });
    return () => {
      if (timer !== null) clearTimeout(timer);
      stopView();
      stopMap();
    };
  }, []);
  return null;
}
