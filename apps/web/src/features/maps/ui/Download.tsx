// Downloading an area: a frame over the map that the user moves the map beneath, a card with
// what the download will cost, and progress while it runs. Each download is started by a press
// of a button here; an area that needs several shows the button again after each.

import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { distance, formatDistance } from '@talcmap/core';
import type { Bounds } from '@talcmap/core';
import { liveMap, projection } from '../../../map/view.js';
import type { Projection } from '../../../overlay/index.js';
import { Icon, Seg } from '../../../ui/index.js';
import { attempt } from '../actions.js';
import { demProfile, demSetting } from '../config.js';
import {
  continueDownload,
  dismissDownload,
  download,
  startDownload,
  stopDownload,
} from '../packs/download.js';
import type { DownloadState } from '../packs/download.js';
import { estimatePack } from '../packs/plan.js';
import type { PackRequest } from '../packs/plan.js';
import { activeMap } from '../provider.js';
import { coverage, framing } from '../state.js';
import { formatBytes, formatCount, plural } from './format.js';

/** The frame as fractions of the board: left, top, right, bottom. */
type Box = [number, number, number, number];
export function frameBox(width: number): Box {
  return width <= 810 ? [0.12, 0.09, 0.91, 0.55] : [0.1, 0.13, 1 - 372 / width, 0.85];
}

/** The ground inside the frame. */
export function frameGround(p: Projection, [l, t, r, b]: Box = frameBox(p.width)): Bounds {
  const tl = p.unproject([p.width * l, p.height * t]);
  const br = p.unproject([p.width * r, p.height * b]);
  return [tl[0], br[1], br[0], tl[1]];
}

/** A name for the framed area: the most important place drawn inside it, if any. */
function suggestName(p: Projection, [l, t, r, b]: Box): string {
  try {
    const map = liveMap();
    if (!map) return '';

    const layers = ['place-city', 'place-town', 'place-village', 'place-small'].filter((id) =>
      map.getLayer(id),
    );
    const found = map.queryRenderedFeatures(
      [
        [p.width * l, p.height * t],
        [p.width * r, p.height * b],
      ],
      { layers },
    );
    const order = ['city', 'town', 'village'];
    const rank = (f: (typeof found)[number]): number => {
      const cls = order.indexOf(String(f.properties['class']));
      return (cls < 0 ? 9 : cls) * 100 + Number(f.properties['rank'] ?? 50);
    };
    const best = found.sort((a, b2) => rank(a) - rank(b2))[0];
    const name: unknown = best?.properties['name:latin'] ?? best?.properties['name'];
    return typeof name === 'string' ? name : '';
  } catch {
    return '';
  }
}

function Progress({ state }: { state: DownloadState }): JSX.Element {
  const running = state.phase === 'running' || state.phase === 'saving';
  const share = state.total ? Math.min(1, state.have / state.total) : 0;
  let words: string;
  if (state.phase === 'running') {
    words = `${formatCount(state.fetched)} of ${formatCount(state.target)} tiles · ${formatBytes(state.bytes)}`;
  } else if (state.phase === 'saving') {
    words = 'Saving…';
  } else if (state.phase === 'waiting') {
    words = `${formatCount(state.have)} of ${formatCount(state.total)} tiles saved. ${plural(state.downloadsLeft, 'more download')} to finish.`;
  } else if (state.phase === 'done') {
    words = 'Ready to use offline.';
  } else {
    words = state.message ?? 'The download failed.';
  }
  return (
    <div class="m-card m-progress" role="status" data-phase={state.phase}>
      <header>
        <b>{running ? `Downloading ${state.name}` : state.name}</b>
      </header>
      <div
        class="m-bar"
        role="progressbar"
        aria-label="Downloaded"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share * 100)}
      >
        <i style={{ width: `${(share * 100).toFixed(1)}%` }} />
      </div>
      <p>{words}</p>
      {state.phase === 'waiting' && state.failed > 0 && (
        <p class="k-note">{plural(state.failed, 'tile')} did not arrive and will be tried again.</p>
      )}
      <footer>
        {state.phase === 'running' && (
          <button type="button" class="k-btn" onClick={stopDownload}>
            Stop
          </button>
        )}
        {state.phase === 'waiting' && (
          <>
            <button type="button" class="k-btn" onClick={dismissDownload}>
              Later
            </button>
            <button
              type="button"
              class="k-btn primary"
              onClick={() =>
                void attempt('Couldn’t download', () => continueDownload(state.packId))
              }
            >
              <Icon name="down" />
              Download next part
            </button>
          </>
        )}
        {(state.phase === 'done' || state.phase === 'failed') && (
          <button
            type="button"
            class="k-btn primary"
            onClick={() => {
              dismissDownload();
              if (state.phase === 'done') coverage.value = false;
            }}
          >
            {state.phase === 'done' ? 'Done' : 'Close'}
          </button>
        )}
      </footer>
    </div>
  );
}

function Framing({ p }: { p: Projection }): JSX.Element {
  const [name, setName] = useState('');
  const [typed, setTyped] = useState(false);
  const [detail, setDetail] = useState<'14' | '13'>('14');
  const [terrain, setTerrain] = useState(true);
  const [mode, setMode] = useState<'box' | 'view'>('box');
  const [custom, setCustom] = useState<Box | null>(null);
  const area: Box = mode === 'view' ? [0, 0, 1, 1] : (custom ?? frameBox(p.width));
  const bounds = frameGround(p, area);
  const [west, south, east, north] = bounds;
  const lat = (north + south) / 2;
  const size =
    formatDistance(distance([west, lat], [east, lat])) +
    ' × ' +
    formatDistance(distance([west, north], [west, south]));
  const resize = (i: number, x: number, y: number) => {
    const next: Box = [...area];
    const [l, t, r, b] = next;
    if (i % 2 === 0) next[0] = Math.max(0.04, Math.min(r - 0.12, x));
    else next[2] = Math.min(0.97, Math.max(l + 0.12, x));
    if (i < 2) next[1] = Math.max(0.05, Math.min(b - 0.1, y));
    else next[3] = Math.min(0.95, Math.max(t + 0.1, y));
    setCustom(next);
  };
  // Accept Escape as soon as the flat download frame appears.
  useLayoutEffect(() => {
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        framing.value = false;
      }
    };
    document.addEventListener('keydown', cancel, true);
    return () => document.removeEventListener('keydown', cancel, true);
  }, []);
  useEffect(() => setCustom(null), [p.width, p.height]);
  const dem = demProfile(demSetting());
  const request: PackRequest = {
    bounds,
    basemapMaxZoom: Number(detail),
    demMaxZoom: terrain ? Math.min(12, dem.maxZoom) : -1,
  };
  const estimate = estimatePack(request);
  // Suggest a name once the map has settled under the frame, until the user types one.
  const settled = `${p.centre[0].toFixed(3)},${p.centre[1].toFixed(3)},${p.zoom.toFixed(1)}`;
  useEffect(() => {
    if (typed) return undefined;
    const timer = setTimeout(() => {
      const found = suggestName(p, area);
      setName(found);
    }, 350);
    return () => clearTimeout(timer);
  }, [settled, typed, custom, mode]);
  const [l, t, r, b] = area;
  const box = {
    left: `${(l * 100).toFixed(2)}%`,
    top: `${(t * 100).toFixed(2)}%`,
    width: `${((r - l) * 100).toFixed(2)}%`,
    height: `${((b - t) * 100).toFixed(2)}%`,
  };
  return (
    <>
      <div class="m-frame" style={box}>
        {mode === 'box' &&
          ['top left', 'top right', 'bottom left', 'bottom right'].map((corner, i) => (
            <button
              type="button"
              key={corner}
              class="m-handle"
              aria-label={'Resize ' + corner}
              style={{
                left: i % 2 ? '100%' : '0%',
                top: i < 2 ? '0%' : '100%',
                cursor: i === 0 || i === 3 ? 'nwse-resize' : 'nesw-resize',
              }}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const rect = e.currentTarget.closest('.t-board')!.getBoundingClientRect();
                resize(
                  i,
                  (e.clientX - rect.left) / rect.width,
                  (e.clientY - rect.top) / rect.height,
                );
              }}
              onKeyDown={(e) => {
                if (!e.key.startsWith('Arrow')) return;
                e.preventDefault();
                e.stopPropagation();
                resize(
                  i,
                  (i % 2 ? r : l) +
                    (e.key === 'ArrowRight' ? 0.02 : e.key === 'ArrowLeft' ? -0.02 : 0),
                  (i < 2 ? t : b) +
                    (e.key === 'ArrowDown' ? 0.02 : e.key === 'ArrowUp' ? -0.02 : 0),
                );
              }}
            />
          ))}
      </div>
      <form
        class="m-card m-framing"
        aria-label="Download an area"
        onSubmit={(event) => {
          event.preventDefault();
          if (estimate.tooLarge) return;
          framing.value = false;
          coverage.value = true;
          void attempt('Couldn’t download', () =>
            startDownload(name.trim() || 'Offline map', request),
          );
        }}
      >
        <header>
          <b>Download for offline use</b>
          <button
            type="button"
            class="k-btn icon"
            aria-label="Cancel"
            onClick={() => (framing.value = false)}
          >
            <Icon name="x" size={16} />
          </button>
        </header>
        <Seg
          label="Area"
          options={[
            { value: 'box', label: 'Resize box' },
            { value: 'view', label: 'Whole view' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <p class="k-note">
          {mode === 'box'
            ? 'Drag corners to resize. Pan or zoom the map.'
            : 'Includes the area behind this panel.'}
        </p>
        <div class="m-cost">
          <b>{estimate.tooLarge ? 'Zoom in for a smaller area' : size}</b>
          <strong>{estimate.tooLarge ? '' : '≈ ' + formatBytes(estimate.bytes)}</strong>
        </div>
        <label class="k-f">
          <span>Name</span>
          <input
            class="k-in"
            value={name}
            maxLength={60}
            placeholder="Offline map"
            onInput={(e) => {
              setTyped(true);
              setName(e.currentTarget.value);
            }}
          />
        </label>
        <Seg
          label="Detail"
          options={[
            { value: '14', label: 'Full detail' },
            { value: '13', label: 'Lighter' },
          ]}
          value={detail}
          onChange={setDetail}
        />
        <button
          type="button"
          role="switch"
          class="m-terrain-switch"
          aria-checked={terrain}
          onClick={() => setTerrain(!terrain)}
        >
          Include terrain for 3D and profiles
          <i />
        </button>
        <table class="m-est">
          <tbody>
            <tr>
              <th scope="row">Map</th>
              <td data-est="basemap-tiles">{formatCount(estimate.basemap.tiles)} tiles</td>
              <td>about {formatBytes(estimate.basemap.bytes)}</td>
            </tr>
            {estimate.dem && (
              <tr>
                <th scope="row">Terrain</th>
                <td data-est="dem-tiles">{formatCount(estimate.dem.tiles)} tiles</td>
                <td>about {formatBytes(estimate.dem.bytes)}</td>
              </tr>
            )}
          </tbody>
        </table>
        <footer>
          <span class="k-note">
            {estimate.tooLarge
              ? 'Area too large'
              : estimate.downloads > 1
                ? `${estimate.downloads} downloads, one press each`
                : ''}
          </span>
          <button
            class="k-btn"
            type="button"
            onClick={() => {
              setCustom(null);
              setMode('box');
            }}
          >
            Reset
          </button>
          <button type="submit" class="k-btn primary" disabled={estimate.tooLarge}>
            <Icon name="down" />
            {estimate.downloads > 1 ? 'Download part 1' : 'Download'}
          </button>
        </footer>
      </form>
    </>
  );
}

/** The board widget: the frame and its card, or the progress of a download. */
export function DownloadWidget(): JSX.Element | null {
  const state = download.value;
  const p = projection.value;
  if (state) return <Progress state={state} />;
  if (!framing.value || !p || activeMap.value?.kind !== 'topo') return null;
  return <Framing p={p} />;
}
