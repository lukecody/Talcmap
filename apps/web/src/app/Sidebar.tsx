import type { JSX } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { basemap } from '../map/view.js';
import { platform } from '../platform/index.js';
import { canEdit, saveState, screen, sideOpen } from '../state/ui.js';
import { setting, setSetting } from '../state/settings.js';
import { APP_NAME, FAVICON } from '../ui/brand.js';
import { MenuItem, MenuLabel, MenuSeparator } from '../ui/controls.js';
import { Icon } from '../ui/Icon.js';
import { openMenu } from '../ui/layer.js';
import {
  command,
  commandEnabled,
  commands,
  registerCommand,
  runCommand,
  shortcutLabel,
} from './commands.js';
import { menuEntriesOf, registerMenuEntry, sidebarSections, slotsVersion } from './slots.js';
import { resetBars } from './BarGrip.js';
import { filterCommands } from '../features/palette/index.js';

export const collapsed = setting<boolean>('layout.collapsed');
registerCommand({
  id: 'view.reset-layout',
  title: 'Reset workspace layout',
  icon: 'reset',
  group: 'View',
  when: () => screen.value === 'editor' && canEdit(),
  run: () => {
    resetBars();
    setSetting('layout.sideWidth', 0);
    setSetting('layout.collapsed', false);
  },
});
registerMenuEntry({ menu: 'board', command: 'view.reset-layout', order: 71, group: 'app' });
registerMenuEntry({ menu: 'board', command: 'board.change-map', order: 43, group: 'board' });

function AppMenu({ close }: { close: () => void }): JSX.Element {
  const [query, setQuery] = useState('');
  const results = query.trim() ? filterCommands(commands(), query) : null;
  const groups: Record<string, string> = { boards: 'File', board: 'Board', app: 'Workspace' };
  const rows: JSX.Element[] = [];
  let group = '';
  const pick = (id: string) => {
    close();
    sideOpen.value = false;
    runCommand(id);
  };
  for (const entry of results?.map((c) => ({ command: c.id, group: 'Matches' })) ??
    menuEntriesOf('board')) {
    const cmd = command(entry.command);
    if (!cmd || !commandEnabled(cmd.id)) continue;
    if (entry.group && entry.group !== group) {
      if (group) rows.push(<MenuSeparator key={'line' + entry.group} />);
      group = entry.group;
      rows.push(<MenuLabel key={group}>{groups[group] ?? group}</MenuLabel>);
    }
    rows.push(
      <MenuItem
        key={cmd.id}
        icon={cmd.icon ?? 'command'}
        label={cmd.title}
        hint={shortcutLabel(cmd.shortcut)}
        onSelect={() => pick(cmd.id)}
      />,
    );
  }
  return (
    <div class="t-command-menu">
      <label class="k-search">
        <Icon name="search" size={16} />
        <input
          aria-label="Find a command"
          placeholder="Find a command…"
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results?.[0]) {
              e.preventDefault();
              pick(results[0].id);
            }
          }}
        />
        <span class="k-key">{shortcutLabel(command('app.palette')?.shortcut)}</span>
      </label>
      {rows.length ? rows : <MenuLabel>No matching commands</MenuLabel>}
    </div>
  );
}

export function SidebarHeader({ compact = false }: { compact?: boolean }): JSX.Element {
  const label = compact ? 'Expand sidebar' : 'Collapse sidebar';
  return (
    <div class={'t-sidehead' + (compact ? ' compact' : '')}>
      <button
        type="button"
        class="k-brand t-brand"
        aria-haspopup="menu"
        aria-label={APP_NAME + ' menu'}
        onClick={(e) =>
          openMenu(e.currentTarget, (close) => <AppMenu close={close} />, {
            label: APP_NAME + ' menu',
            minWidth: 286,
          })
        }
      >
        <img class="k-logo" src={FAVICON} alt="" />
        {!compact && <b>{APP_NAME}</b>}
        <Icon name="chev" size={15} />
      </button>
      <button
        type="button"
        class="k-mini t-collapse"
        data-tip={label}
        aria-label={label}
        aria-expanded={!compact}
        aria-controls="t-sidebar"
        onClick={() => setSetting('layout.collapsed', !compact)}
      >
        <Icon name="sidebar" />
      </button>
      {!compact && (
        <button
          type="button"
          class="k-mini t-drawer-close"
          aria-label="Close drawer"
          onClick={() => {
            sideOpen.value = false;
          }}
        >
          <Icon name="x" />
        </button>
      )}
    </div>
  );
}
const SAVE_TEXT = {
  saved: 'Saved on this device',
  saving: 'Saving…',
  failed: 'Not saved: storage is unavailable',
} as const;

/** The side panel. */
export function Sidebar(): JSX.Element {
  void slotsVersion.value;
  const state = saveState.value;
  const temporary = platform().storage.temporary;
  const map = basemap.value;
  return (
    <aside id="t-sidebar" class="k-side t-side" aria-label="Talcs and phases">
      <SidebarHeader />
      {sidebarSections().map((section) => (
        <section key={section.id} aria-label={section.title}>
          <div class="t-sec">
            <span class="k-group">
              {section.icon && <Icon name={section.icon} size={16} />}
              {section.title}
            </span>
            {section.Action && <section.Action />}
          </div>
          <section.Body />
        </section>
      ))}
      <div class="k-foot">
        <div class="t-saved" role="status">
          <Icon name={temporary || state === 'failed' ? 'x' : 'tick'} size={14} />
          {temporary ? 'Export before closing' : SAVE_TEXT[state]}
        </div>
        {map && (
          <div class="t-saved t-mapstatus">
            <Icon name="offline" size={14} />
            {map.status ? map.status() : `${map.name} · works offline`}
          </div>
        )}
      </div>
    </aside>
  );
}

export const sideWidth = setting<number>('layout.sideWidth');

export function SidebarDivider(): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const [size, setSize] = useState({ width: 264, max: 460 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const host = el.closest<HTMLElement>('.t-app')!;
    const sidebar = host.querySelector<HTMLElement>('.t-side')!;
    const observer = new ResizeObserver(() => {
      const width = sidebar.offsetWidth;
      if (width) setSize({ width, max: Math.min(460, Math.floor(host.clientWidth * 0.38)) });
    });
    observer.observe(sidebar);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  const clampWidth = (width: number) => Math.min(size.max, Math.max(212, Math.round(width)));
  const reset = () => setSetting('layout.sideWidth', 0);
  const finish = (e: PointerEvent) => {
    if (drag.current === null) return;
    const host = ref.current!.closest<HTMLElement>('.t-app')!;
    drag.current = null;
    host.classList.remove('resizing');
    if (e.type === 'pointerup')
      setSetting(
        'layout.sideWidth',
        clampWidth(parseFloat(host.style.getPropertyValue('--side-width')) || size.width),
      );
    else host.style.setProperty('--side-width', sideWidth.peek() ? sideWidth.peek() + 'px' : '');
  };
  return (
    <div
      class="t-divider"
      ref={ref}
      role="separator"
      aria-label="Resize sidebar"
      aria-controls="t-sidebar"
      aria-orientation="vertical"
      aria-valuemin={212}
      aria-valuemax={size.max}
      aria-valuenow={size.width}
      tabIndex={0}
      data-tip="Drag to resize · Double-click to reset"
      onPointerDown={(e) => {
        if (e.button || !e.isPrimary) return;
        const host = e.currentTarget.closest<HTMLElement>('.t-app')!;
        drag.current = e.clientX - host.querySelector('.t-side')!.getBoundingClientRect().width;
        host.classList.add('resizing');
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current === null || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        e.currentTarget
          .closest<HTMLElement>('.t-app')!
          .style.setProperty('--side-width', clampWidth(e.clientX - drag.current) + 'px');
      }}
      onPointerUp={finish}
      onLostPointerCapture={finish}
      onPointerCancel={finish}
      onDblClick={reset}
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(e.key)) return;
        e.stopPropagation();
        e.preventDefault();
        if (e.key === 'Enter') return reset();
        const delta = (e.shiftKey ? 40 : 10) * (e.key === 'ArrowLeft' ? -1 : 1);
        setSetting(
          'layout.sideWidth',
          e.key === 'Home' ? 212 : e.key === 'End' ? size.max : clampWidth(size.width + delta),
        );
      }}
    />
  );
}
