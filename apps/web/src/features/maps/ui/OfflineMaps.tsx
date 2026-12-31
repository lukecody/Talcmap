// The offline maps manager: what is installed, how much room it takes, and renaming, deleting,
// exporting, importing and finishing packs.

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { DialogHeader, Icon, toast } from '../../../ui/index.js';
import { attempt, changeMap, packBasemap, showGround } from '../actions.js';
import { continueDownload, download, downloadRunning } from '../packs/download.js';
import { deletePack, loadPacks, packs, renamePack } from '../packs/library.js';
import { storageInfo } from '../packs/store.js';
import type { StorageInfo } from '../packs/store.js';
import { exportPack, pickAndImport } from '../packs/transfer.js';
import type { PackManifest } from '../packs/types.js';
import { packBytes } from '../packs/types.js';
import { activeMap } from '../provider.js';
import { coverage, framing } from '../state.js';
import { formatBytes, formatCount, formatDate } from './format.js';

function describe(pack: PackManifest): string {
  const parts: string[] = [];
  const layer = pack.basemap ?? pack.dem;
  if (layer) parts.push(`Zoom ${layer.minZoom}–${layer.maxZoom}`);
  const tiles = (pack.basemap?.tiles ?? 0) + (pack.dem?.tiles ?? 0);
  if (tiles) parts.push(`${formatCount(tiles)} tiles`);
  parts.push(formatBytes(packBytes(pack)));
  const date = formatDate(pack.created);
  if (date) parts.push(date);
  return parts.join(' · ');
}

function kind(pack: PackManifest): string | null {
  if (!pack.complete) return 'Part downloaded';
  if (pack.kind !== 'file') return null;
  if (!pack.basemap) return 'Elevation';
  if (pack.basemap.schema === 'protomaps') return 'Protomaps';
  if (pack.basemap.schema === 'raster') return 'Picture map';
  if (pack.basemap.schema === 'unknown') return 'Unknown layers';
  return 'Imported';
}

function Row({ pack, close }: { pack: PackManifest; close: () => void }): JSX.Element {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const onWorld = activeMap.value !== null;
  const own = pack.basemap && pack.basemap.schema !== 'openmaptiles';
  const tag = kind(pack);
  return (
    <li class="m-pack" data-pack={pack.id}>
      <div class="m-pack-main">
        <input
          class="m-name"
          aria-label="Name"
          value={pack.name}
          maxLength={60}
          spellcheck={false}
          onChange={(e) => void renamePack(pack.id, e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <small>
          {tag && <em class="k-tag">{tag}</em>}
          {describe(pack)}
        </small>
      </div>
      <div class="m-pack-acts">
        {!pack.complete && (
          <button
            type="button"
            class="k-btn"
            disabled={downloadRunning() || download.value?.phase === 'running'}
            onClick={() => {
              close();
              void attempt('Couldn’t download', () => continueDownload(pack.id));
            }}
          >
            Continue
          </button>
        )}
        {own && onWorld && (
          <button
            type="button"
            class="k-btn"
            onClick={() => {
              changeMap(packBasemap(pack));
              close();
            }}
          >
            Use
          </button>
        )}
        <button
          type="button"
          class="k-btn icon"
          aria-label={`Show ${pack.name} on the map`}
          data-tip="Zoom to area"
          disabled={!onWorld}
          onClick={() => {
            coverage.value = true;
            showGround(pack.bounds);
            close();
          }}
        >
          <Icon name="fit" />
        </button>
        <button
          type="button"
          class="k-btn icon"
          aria-label={`Export ${pack.name}`}
          data-tip="Export as one file"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void attempt('Couldn’t export', () => exportPack(pack.id)).then((saved) => {
              setBusy(false);
              if (saved) toast(`Saved ${saved}`);
            });
          }}
        >
          <Icon name="down" />
        </button>
        {confirm ? (
          <button
            type="button"
            class="k-btn m-danger"
            onClick={() => void attempt('Couldn’t delete', () => deletePack(pack.id))}
            onBlur={() => setConfirm(false)}
          >
            Delete?
          </button>
        ) : (
          <button
            type="button"
            class="k-btn icon"
            aria-label={`Delete ${pack.name}`}
            data-tip="Remove download"
            onClick={() => setConfirm(true)}
          >
            <Icon name="bin" />
          </button>
        )}
      </div>
    </li>
  );
}

function storageWords(info: StorageInfo | null): string {
  if (!info || info.used === null) return '';
  const free =
    info.quota !== null ? ` · ${formatBytes(Math.max(0, info.quota - info.used))} free` : '';
  return `${formatBytes(info.used)} used${free}`;
}

/** The dialog body. */
export function OfflineMapsDialog({ close }: { close: () => void }): JSX.Element {
  const list = packs.value;
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [importing, setImporting] = useState(false);
  useEffect(() => {
    void loadPacks();
  }, []);
  useEffect(() => {
    void storageInfo().then(setInfo);
  }, [list]);
  const map = activeMap.value;
  return (
    <>
      <DialogHeader title="Offline maps" close={close} />
      <div class="k-db">
        {list.length ? (
          <ul class="m-packs">
            {list.map((pack) => (
              <Row key={pack.id} pack={pack} close={close} />
            ))}
          </ul>
        ) : (
          <p class="k-note m-empty">
            None yet. On a real-map board, choose Download an area and frame the ground you need.
          </p>
        )}
      </div>
      <div class="k-df">
        <span class="k-note m-storage">{storageWords(info)}</span>
        {list.length > 0 && map && (
          <button
            type="button"
            class="k-btn t-tog"
            aria-pressed={coverage.value}
            onClick={() => (coverage.value = !coverage.value)}
          >
            Show coverage
          </button>
        )}
        <button
          type="button"
          class="k-btn"
          disabled={importing}
          onClick={() => {
            setImporting(true);
            void attempt('Couldn’t import', pickAndImport).then((manifest) => {
              setImporting(false);
              if (manifest) toast(`Imported ${manifest.name}`);
            });
          }}
        >
          <Icon name="upload" />
          Import…
        </button>
        {map?.kind === 'topo' && (
          <button
            type="button"
            class="k-btn primary"
            onClick={() => {
              framing.value = true;
              close();
            }}
          >
            Download an area
          </button>
        )}
      </div>
    </>
  );
}
