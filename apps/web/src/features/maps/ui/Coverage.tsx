// The ground installed packs cover, outlined on the map.

import type { JSX } from 'preact';
import { projection } from '../../../map/view.js';
import { download } from '../packs/download.js';
import { packs } from '../packs/library.js';
import { activeMap } from '../provider.js';
import { coverage, framing } from '../state.js';

/** The board widget. Shows while asked for, while framing a download and while one runs. */
export function CoverageWidget(): JSX.Element | null {
  const p = projection.value;
  const list = packs.value;
  if (!p || !activeMap.value || !list.length) return null;
  if (!coverage.value && !framing.value && !download.value) return null;
  return (
    <div class="m-coverage" aria-hidden="true">
      {list.map((pack) => {
        const [w, s, e, n] = pack.bounds;
        const a = p.project([w, n]);
        const b = p.project([e, s]);
        const width = b[0] - a[0];
        const height = b[1] - a[1];
        if (b[0] < 0 || b[1] < 0 || a[0] > p.width || a[1] > p.height) return null;
        if (width < 6 || height < 6) return null;
        return (
          <div
            key={pack.id}
            class={`m-cover${pack.complete ? '' : ' part'}`}
            data-pack={pack.id}
            style={{
              left: `${a[0].toFixed(1)}px`,
              top: `${a[1].toFixed(1)}px`,
              width: `${width.toFixed(1)}px`,
              height: `${height.toFixed(1)}px`,
            }}
          >
            {width > 90 && <span>{pack.name}</span>}
          </div>
        );
      })}
    </div>
  );
}
