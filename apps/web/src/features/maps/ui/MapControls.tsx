import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { registerBoardWidget, registerDialog, showDialog } from '../../../app/slots.js';
import { DisplayModeButton } from './DisplayMode.js';
import { BarGrip } from '../../../app/BarGrip.js';
import { styles, styleChoice, worldStyle } from '../style/variants.js';
import { changeMap } from '../actions.js';
import { runCommand } from '../../../app/commands.js';
import { basemap, camera } from '../../../map/view.js';
import { canEdit, pin, sideOpen } from '../../../state/ui.js';
import {
  DialogHeader,
  Icon,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  openMenu,
  toast,
} from '../../../ui/index.js';
import { board } from '../../../state/board.js';
import { activeMap } from '../provider.js';
import { download } from '../packs/download.js';
import { framing } from '../state.js';

import { in3D, toggleTerrain, views, tilt } from '../terrain.js';
import { setSetting } from '../../../state/settings.js';
import { coordinateFormatters } from '../../../map/formatters.js';
import type { PlaceResult } from '../../../map/basemaps.js';

async function locate(): Promise<[number, number, number]> {
  if (document.documentElement.dataset.desktop === 'macos') {
    const { tauriBridge } = await import('../../../platform/tauri.js');
    return (await tauriBridge()).invoke<[number, number, number]>('current_location');
  }
  if (!navigator.geolocation)
    throw new Error('Location is unavailable here. Search for a place instead.');
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve([coords.longitude, coords.latitude, coords.accuracy]),
      (e) =>
        reject(
          new Error(
            e.code === 1
              ? 'Location blocked. Allow location access in settings.'
              : 'Could not find your location. Try again or search for a place.',
          ),
        ),
      { timeout: 15000, maximumAge: 30000 },
    ),
  );
}

function Places({ close }: { close: () => void }): JSX.Element {
  const [items, setItems] = useState<PlaceResult[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const show = (place: PlaceResult) => {
    close();
    pin.value = place.at;
    camera()?.flyTo(place.at, place.zoom ?? 12);
  };
  const search = async (field: HTMLInputElement) => {
    const value = field.value;
    const query = value.trim();
    setText(value);
    setItems([]);
    if (query.length < 2) {
      setBusy(false);
      return;
    }
    const at = coordinateFormatters()
      .filter((f) => f.id !== 'training-area')
      .map((f) => f.parse(query))
      .find(Boolean);
    setBusy(true);
    const results = at ? [{ name: query, at, zoom: 14 }] : await basemap.peek()?.search?.(query);
    if (field.value === value) {
      setItems(results ?? []);
      setBusy(false);
    }
  };
  return (
    <>
      <DialogHeader title="Find a place" close={close} />
      <div class="k-db">
        <input
          class="k-in"
          data-autofocus
          aria-label="Place or coordinates"
          placeholder="Town, city, grid reference or lat, lon"
          value={text}
          onInput={(e) => void search(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && items[0]) show(items[0]);
          }}
        />
        <div>
          {items.map((item, i) => (
            <button type="button" key={i} class="k-mi t-res" onClick={() => show(item)}>
              <Icon name="globe" />
              <span>
                <b>{item.name}</b>
                <small>
                  {item.detail && item.detail + ' · '} {item.at[1].toFixed(4)},{' '}
                  {item.at[0].toFixed(4)}
                </small>
              </span>
            </button>
          ))}
          {!items.length && (
            <p class="k-note" role="status">
              {busy
                ? 'Searching…'
                : text.trim().length < 2
                  ? 'Try “London, United Kingdom” or “51.51, -0.13”.'
                  : 'No match. Try a nearby town or coordinates.'}
            </p>
          )}
        </div>
        <small class="k-note">
          Town and city names from GeoNames (CC BY 4.0) and your offline maps. Searches stay on this
          device.
        </small>
      </div>
    </>
  );
}

function MapControls(): JSX.Element | null {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const world = activeMap.value;
  if (!canEdit() || framing.value || download.value) return null;
  const topo = world?.kind === 'topo';
  const terrain = topo && in3D();
  const currentStyle = styleChoice(
    board.value.basemap.kind === 'world' ? board.value.basemap.style : undefined,
  );
  const locateMe = async () => {
    const current = basemap.peek();
    setError('');
    setBusy(true);
    try {
      const [lon, lat, accuracy] = await locate();
      if (current !== basemap.peek()) return;
      if (Math.abs(lat) > 85) throw new Error('Outside map coverage.');
      pin.value = [lon, lat];
      camera()?.flyTo([lon, lat], accuracy > 1500 ? 11 : 15);
      toast('My location · accurate to about ' + Math.ceil(accuracy) + ' m');
    } catch (e) {
      if (current === basemap.peek()) setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      class="m-switch"
      data-world={world ? true : undefined}
      role="group"
      aria-label="Map controls"
    >
      <BarGrip name="Map" />
      {world && (busy || error) && (
        <div class="m-location-status" role="status">
          {busy ? 'Finding your location…' : error}
          {error && (
            <button
              type="button"
              class="k-mini"
              aria-label="Dismiss location error"
              onClick={() => setError('')}
            >
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
      )}
      {world && (
        <>
          <button
            type="button"
            class="t-tool"
            aria-label="Find a place"
            data-tip="Place or coordinates"
            onClick={() => showDialog('places')}
          >
            <Icon name="search" />
          </button>
          <button
            type="button"
            class="t-tool"
            aria-label="My location"
            data-tip="Locate me once"
            disabled={busy}
            onClick={() => void locateMe()}
          >
            {busy ? '…' : <Icon name="locate" />}
          </button>
        </>
      )}
      <DisplayModeButton />
      <span class="m-display-rule" aria-hidden="true" />
      <button
        type="button"
        class="t-tool m-map-button"
        aria-label="Map options"
        aria-haspopup="menu"
        data-tip="Styles and downloads"
        onClick={(e) =>
          openMenu(
            e.currentTarget,
            (close) => {
              const act = (id: string) => () => {
                close();
                sideOpen.value = false;
                runCommand(id);
              };
              return (
                <>
                  {topo && (
                    <>
                      <MenuLabel>Map style</MenuLabel>
                      {styles.map((style) => (
                        <MenuItem
                          key={style.key}
                          label={style.label}
                          lead={
                            <span class={'m-swatch m-swatch-' + style.key} aria-hidden="true" />
                          }
                          checked={style === currentStyle}
                          onSelect={() => {
                            close();
                            if (style !== currentStyle) changeMap(worldStyle(style.key));
                          }}
                        />
                      ))}
                      <MenuSeparator />
                    </>
                  )}
                  <MenuItem label="Change map…" icon="layers" onSelect={act('board.change-map')} />
                  {topo && (
                    <MenuItem
                      label="Download this area…"
                      icon="down"
                      onSelect={act('maps.download')}
                    />
                  )}
                  <MenuItem label="Offline maps" icon="offline" onSelect={act('maps.offline')} />
                </>
              );
            },
            { label: 'Map options', align: 'right' },
          )
        }
      >
        <Icon name="layers" size={16} />
        <span>{topo ? currentStyle.short : 'Map'}</span>
        <Icon name="chev" size={12} />
      </button>
      {topo && (
        <button
          type="button"
          class="t-tool"
          aria-label={terrain ? 'Back to 2D' : '3D terrain'}
          aria-pressed={terrain}
          data-tip={terrain ? 'Flatten map' : 'Tilt terrain'}
          onClick={toggleTerrain}
        >
          {terrain ? '2D' : '3D'}
        </button>
      )}
      {terrain && (
        <button
          type="button"
          class="t-tool m-map-button"
          aria-label="Terrain tilt"
          data-tip="Adjust viewing angle"
          aria-haspopup="menu"
          onClick={(e) =>
            openMenu(
              e.currentTarget,
              (close) => (
                <>
                  <MenuLabel>Terrain tilt</MenuLabel>
                  {views.map((v) => (
                    <MenuItem
                      key={v.label}
                      label={v.label}
                      checked={tilt() === v}
                      onSelect={() => {
                        close();
                        setSetting('map.terrainTilt', v.pitch);
                      }}
                    />
                  ))}
                </>
              ),
              { label: 'Terrain tilt', align: 'right' },
            )
          }
        >
          <span>{tilt().label}</span>
          <Icon name="chev" size={12} />
        </button>
      )}
    </div>
  );
}
registerDialog({
  id: 'places',
  title: 'Find a place',
  render: (_, close) => <Places close={close} />,
});
registerBoardWidget({ id: 'map-controls', order: 45, Component: MapControls });
