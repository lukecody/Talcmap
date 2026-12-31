// Search sources: grid references, places on the basemap, marks on the board, and a symbol
// described in words (which starts placing it).

import {
  findTalc,
  isGraphic,
  isLabel,
  isUnit,
  toggleTalc,
  zoomForMetresPerPixel,
} from '@talcmap/core';
import type { SearchResult } from '../../app/search.js';
import { registerSearchSource } from '../../app/search.js';
import { coordinateFormatter, coordinateFormatters } from '../../map/formatters.js';
import { basemap, camera } from '../../map/view.js';
import { itemKind } from '../../overlay/index.js';
import { board, edit } from '../../state/board.js';
import { phaseId, pin, select, selectedId } from '../../state/ui.js';
import { setTool } from '../../tools/registry.js';
import { Markup } from '../../ui/index.js';
import { symbolSvg, symbolTitle } from '../../state/symbols.js';
import { fitMarks } from '../select/fit.js';
import { describedSidc, placeDescribed } from '../units/placing.js';

registerSearchSource({
  id: 'coordinates',
  order: 10,
  search(query) {
    const current = coordinateFormatter(basemap.value?.formatter);
    const formatter =
      current.id === 'latlon'
        ? (coordinateFormatters().find((f) => f.id !== 'training-area' && f.parse(query)) ??
          current)
        : current;
    const at = formatter.parse(query);
    if (!at) return [];
    return [
      {
        icon: 'globe',
        label: `Go to ${formatter.prefix.toLowerCase()} ${query}`,
        detail: formatter.name,
        run() {
          pin.value = at;
          camera()?.flyTo(at, zoomForMetresPerPixel(at[1], 2));
        },
      },
    ];
  },
});

registerSearchSource({
  id: 'places',
  order: 20,
  async search(query) {
    const places = (await basemap.value?.search?.(query)) ?? [];
    return places.map((place) => ({
      icon: 'globe',
      label: place.name,
      detail: place.detail ?? 'Place',
      run() {
        pin.value = place.at;
        camera()?.flyTo(place.at, place.zoom);
      },
    }));
  },
});

registerSearchSource({
  id: 'items',
  order: 30,
  search(query) {
    const q = query.toLowerCase();
    const doc = board.value;
    const out: SearchResult[] = [];
    for (const item of doc.items) {
      const kind = itemKind(item.kind);
      const words = kind?.describe?.(item, doc);
      if (!words?.title) continue;
      // Graphics with no name of their own would match on their type alone: skip them.
      if (!isUnit(item) && !isLabel(item) && !(isGraphic(item) && item.name)) continue;
      const hay = `${words.title} ${words.detail ?? ''}`.toLowerCase();
      if (!hay.includes(q)) continue;
      const talc = findTalc(doc, typeof item.talc === 'string' ? item.talc : '');
      const result: SearchResult = {
        icon: 'line',
        label: words.title,
        detail: talc?.name ?? '',
        run() {
          if (talc && !talc.on) edit((b) => toggleTalc(b, talc.id, true));
          setTool('select');
          select(item.id);
          const at = kind?.anchor?.(item, board.value, phaseId.value);
          // Wait for the inspector and selection bar to lay out before measuring.
          requestAnimationFrame(() => {
            if (selectedId.peek() === item.id)
              fitMarks(isGraphic(item) ? item.pts : at ? [at] : []);
          });
        },
      };
      if (isUnit(item)) result.lead = <Markup svg={symbolSvg(item.sidc, 26)} class="t-sym" />;
      out.push(result);
    }
    return out;
  },
});

registerSearchSource({
  id: 'describe-unit',
  order: 40,
  search(query) {
    // Anything the description names: one of the nine simple arms, or a symbol from the full set.
    const described = describedSidc(query);
    if (described.source === 'none') return [];
    return [
      {
        lead: <Markup svg={symbolSvg(described.sidc, 26)} class="t-sym" />,
        label: `Place: ${symbolTitle(described.sidc)}`,
        detail: 'Then click the map',
        run: () => placeDescribed(query),
      },
    ];
  },
});
