// The app shell: the home screen or the editor, with the layer for dialogs and menus, and toasts.

import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { MapView } from '../map/MapView.js';
import { basemap } from '../map/view.js';
import { board } from '../state/board.js';
import { registerSetting, setting } from '../state/settings.js';
import { brief, nativeReducedTransparency, screen, sideOpen } from '../state/ui.js';
import { LayerHost } from '../ui/layer.js';
import { Toasts } from '../ui/toast.js';
import { Board } from './Board.js';
import { Header } from './Header.js';
import { Home } from './Home.js';
import { Tooltips } from './Tooltips.js';
import { Sidebar, SidebarHeader, SidebarDivider, sideWidth, collapsed } from './Sidebar.js';
import '../styles/low-light.css';

const lowLight = 'view.lowLight';
registerSetting({
  key: lowLight,
  label: 'Low light',
  description:
    'Darken the controls and dim the base map. Symbol colours and exports stay the same.',
  default: false,
  ui: { kind: 'toggle' },
});

const glass = 'view.frostedGlass';
registerSetting({
  key: glass,
  label: 'Frosted glass',
  description: 'Blur the map behind the floating bars.',
  default: true,
  ui: { kind: 'toggle' },
});

const glassOpacity = 'view.glassOpacity';
registerSetting({
  key: glassOpacity,
  label: 'Glass opacity',
  default: 50,
  ui: { kind: 'range', min: 30, max: 95, step: 5, unit: '%', when: glass },
});

function Editor(): JSX.Element {
  const instance = basemap.value;
  // A negated CSS query still evaluates to unknown on WebKit without this feature.
  const [media] = useState(() => matchMedia('(prefers-reduced-transparency: reduce)'));
  const [reduce, setReduce] = useState(media.matches);
  useEffect(() => {
    const update = () => setReduce(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [media]);
  const frosted = setting<boolean>(glass).value && !reduce && !nativeReducedTransparency.value;
  const cls = `k-app t-app${collapsed.value ? ' collapsed' : ''}${brief.value ? ' brief' : ''}${sideOpen.value ? ' side-open' : ''}`;
  return (
    <div
      class={cls}
      style={{
        '--side-width': sideWidth.value ? sideWidth.value + 'px' : undefined,
        '--glass-opacity': setting<number>(glassOpacity).value / 100,
      }}
      data-glass={frosted ? 'on' : 'off'}
    >
      <Sidebar />
      {sideOpen.value && (
        <button
          type="button"
          class="t-sidescrim"
          aria-label="Close the side panel"
          onClick={() => {
            sideOpen.value = false;
          }}
        />
      )}
      <main class="t-main">
        <SidebarDivider />
        <Header>{collapsed.value && !brief.value && <SidebarHeader compact />}</Header>
        {instance && (
          <Board>
            <MapView key={board.peek().id} instance={instance} view={board.peek().view} />
          </Board>
        )}
      </main>
      <Tooltips />
    </div>
  );
}

/** The whole app. */
export function App(): JSX.Element {
  const which = screen.value;
  const dim = setting<boolean>(lowLight).value;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-low-light', dim);
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (theme) theme.content = getComputedStyle(root).backgroundColor;
  }, [dim]);
  return (
    <>
      {which === 'editor' ? <Editor /> : which === 'home' ? <Home /> : <div class="t-loading" />}
      <div class="k-layer">
        <LayerHost />
      </div>
      <Toasts />
    </>
  );
}
