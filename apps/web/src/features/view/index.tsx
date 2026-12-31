// The view: zoom and fit commands, the grid reference and scale bar, and the marking banner.

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { registerCommand } from '../../app/commands.js';
import { registerBoardWidget } from '../../app/slots.js';
import { coordinateFormatter } from '../../map/formatters.js';
import { basemap, camera, projection } from '../../map/view.js';
import { Icon, MenuItem, MenuLabel, MenuSeparator, openMenu } from '../../ui/index.js';
import { setting, setSetting } from '../../state/settings.js';
import { board } from '../../state/board.js';
import { readoutPixel, viewOnly } from '../../state/ui.js';

/** A round length for a scale bar about `target` pixels long: `{ metres, pixels, label }`. */
export function scaleBar(
  metresPerPixel: number,
  target = 110,
): { metres: number; pixels: number; label: string } {
  const m = target * metresPerPixel;
  const p = 10 ** Math.floor(Math.log10(m));
  const metres = [5, 2, 1].map((f) => f * p).find((v) => v <= m) ?? p;
  return {
    metres,
    pixels: metres / metresPerPixel,
    label: metres >= 1000 ? `${metres / 1000} km` : `${metres} m`,
  };
}

function Readout(): JSX.Element | null {
  const p = projection.value;
  if (!p) return null;
  const formatter = coordinateFormatter(
    basemap.value?.formatter === 'latlon'
      ? setting<string>('map.coordinates').value
      : basemap.value?.formatter,
  );
  if (formatter.id === 'picture-local')
    return (
      <div class="t-read">
        <span>Uncalibrated picture</span>
      </div>
    );
  const pixel = readoutPixel.value;
  const at = pixel ? p.unproject(pixel) : null;
  const geo = basemap.value?.formatter === 'latlon' && !viewOnly.value;
  const pos = at ?? p.centre;
  const shown =
    geo && formatter.format(pos) === 'Outside grid' ? coordinateFormatter('mgrs') : formatter;
  const read = shown.format(pos) === 'Outside grid' ? coordinateFormatter('latlon') : shown;
  const grid = setting<boolean>('map.grid').value;
  const outside =
    geo && (!pos.every(Number.isFinite) || Math.abs(pos[0]) > 180 || Math.abs(pos[1]) > 85.051129);
  const value =
    read.id === 'latlon'
      ? 'Lat ' + pos[1].toFixed(5) + '  Lon ' + pos[0].toFixed(5)
      : read.prefix + ' ' + read.format(pos);
  const text = outside ? 'Outside map' : value;
  const bar = scaleBar(p.metresPerPixel());
  return (
    <div class="t-read">
      <span class={'t-gref' + (geo ? ' geo' : '')}>
        {geo ? (
          <button
            type="button"
            aria-haspopup="menu"
            aria-label={'Grid reference · ' + text}
            data-tip="Grid reference and grid lines"
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                (close) => (
                  <>
                    <MenuLabel>Grid reference</MenuLabel>
                    {['mgrs', 'bng', 'latlon'].map((id, i) => (
                      <MenuItem
                        key={id}
                        label={['MGRS', 'British grid', 'Latitude and longitude'][i]}
                        checked={formatter.id === id}
                        onSelect={() => {
                          close();
                          setSetting('map.coordinates', id);
                        }}
                      />
                    ))}
                    <MenuSeparator />
                    <MenuItem
                      label={grid ? 'Hide grid lines' : 'Show grid lines'}
                      onSelect={() => {
                        close();
                        setSetting('map.grid', !grid);
                      }}
                    />
                    {grid && (
                      <MenuLabel>
                        {p.perspectiveZoom
                          ? 'Lines appear in 2D'
                          : p.metresPerPixel() > 120
                            ? 'Zoom in to see lines'
                            : p.metresPerPixel() > 18
                              ? '10 km grid'
                              : p.metresPerPixel() < 1.7
                                ? '100 m grid'
                                : '1 km grid'}
                      </MenuLabel>
                    )}
                    {formatter.id !== read.id && (
                      <MenuLabel>
                        Outside {formatter.prefix} coverage · showing {read.prefix}
                      </MenuLabel>
                    )}
                  </>
                ),
                { label: 'Grid reference' },
              )
            }
          >
            {text} <Icon name="chev" size={12} />
          </button>
        ) : (
          text
        )}
      </span>
      <span class="t-scale">
        <i style={{ width: `${bar.pixels.toFixed(1)}px` }} />
        <em>{bar.label}</em>
      </span>
    </div>
  );
}

function MarkingBanner(): JSX.Element | null {
  const marking = board.value.marking;
  if (!marking?.text) return null;
  return (
    <div class="t-marking" style={marking.colour ? { '--mark': marking.colour } : undefined}>
      {marking.text}
    </div>
  );
}

// Credit each source once per session. The editor keeps the full credits in Settings.
// Standalone Talc Packs have no Settings dialog, so their credits stay visible.
const credited = new Set<string>();

function Attribution(): JSX.Element | null {
  const text = basemap.value?.attribution;
  const viewer = viewOnly.value;
  const [shown, setShown] = useState('');
  useEffect(() => {
    if (viewer || !text || credited.has(text)) return;
    setShown(text);
    const timer = setTimeout(() => {
      credited.add(text);
      setShown('');
    }, 5000);
    return () => clearTimeout(timer);
  }, [text, viewer]);
  if (!text || (!viewer && shown !== text)) return null;
  return <div class="t-attr">{text}</div>;
}

registerBoardWidget({ id: 'readout', order: 30, Component: Readout });
registerBoardWidget({ id: 'marking', order: 5, Component: MarkingBanner });
registerBoardWidget({ id: 'attribution', order: 40, Component: Attribution });

registerCommand({
  id: 'view.zoom-in',
  title: 'Zoom in',
  group: 'View',
  icon: 'plus',
  shortcut: ['Plus', 'Equals'],
  run: () => camera()?.zoomBy(1.5),
});

registerCommand({
  id: 'view.zoom-out',
  title: 'Zoom out',
  group: 'View',
  icon: 'minus',
  shortcut: 'Minus',
  run: () => camera()?.zoomBy(1 / 1.5),
});

registerCommand({
  id: 'view.fit',
  title: 'Fit the whole area',
  group: 'View',
  icon: 'fit',
  shortcut: 'F',
  run: () => camera()?.fit(),
});
