// Changing the map an existing board is drawn on.

import { ImageMapDialog } from './ImageMap.js';
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { Basemap } from '@talcmap/core';
import { board } from '../../../state/board.js';
import { DialogHeader, Icon } from '../../../ui/index.js';
import { basemapKey, changeMap, packBasemap } from '../actions.js';
import { styles, worldStyle } from '../style/variants.js';
import { importedMaps } from '../provider.js';

interface Choice {
  key: string;
  basemap: Basemap;
  icon: string;
  label: string;
  note: string;
}

/** The dialog body. */
export function ChangeMapDialog({ close }: { close: () => void }): JSX.Element {
  const choices: Choice[] = [
    {
      key: 'training-area',
      basemap: { kind: 'training-area' },
      icon: 'grid',
      label: 'Training Area',
      note: 'Invented ground. Always offline.',
    },
    ...styles.map((s) => ({
      key: s.key,
      basemap: worldStyle(s.key),
      icon: s.key === 'world' ? 'globe' : 'layers',
      label: s.key === 'world' ? 'Real map' : s.label,
      note: s.note,
    })),
    ...importedMaps().map((pack) => ({
      key: pack.id,
      basemap: packBasemap(pack),
      icon: 'file',
      label: pack.name,
      note: 'Imported map file.',
    })),
  ];
  const current = basemapKey(board.value.basemap);
  const [pick, setPick] = useState(
    choices.find((c) => basemapKey(c.basemap) === current)?.key ?? '',
  );
  const chosen = choices.find((c) => c.key === pick);
  const [picture, setPicture] = useState(false);
  if (picture) return <ImageMapDialog close={close} replace />;
  return (
    <>
      <DialogHeader title="Map" close={close} />
      <div class="k-db">
        <div class="t-opts" role="radiogroup" aria-label="Map">
          {choices.map((c) => (
            <button
              type="button"
              class="t-opt"
              role="radio"
              key={c.key}
              data-map={c.key}
              aria-checked={c.key === pick}
              onClick={() => setPick(c.key)}
            >
              <span class="t-oic">
                <Icon name={c.icon} size={20} />
              </span>
              <span>
                <b>{c.label}</b>
                <small>{c.note}</small>
              </span>
            </button>
          ))}
        </div>
        <button type="button" class="t-opt" data-map="image" onClick={() => setPicture(true)}>
          <span class="t-oic">
            <Icon name="image" size={20} />
          </span>
          <span>
            <b>Picture map</b>
            <small>Use a scan, aerial photo or illustration offline.</small>
          </span>
        </button>
        <p class="k-note">Marks keep their positions on the ground.</p>
      </div>
      <div class="k-df">
        <span class="k-push" />
        <button type="button" class="k-btn" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          class="k-btn primary"
          disabled={!chosen || basemapKey(chosen.basemap) === current}
          onClick={() => {
            if (chosen) changeMap(chosen.basemap);
            close();
          }}
        >
          Change map
        </button>
      </div>
    </>
  );
}
