// The desktop app's own features: real files (Save, Save As, Open Recent, Show in Finder), the
// native menu bar, the window's title and unsaved mark, closing and quitting, and updates.
// Loaded only inside the desktop app (platform/host.ts), after the app has started.

import { effect } from '@preact/signals';
import { command, registerCommand } from '../../app/commands.js';
import { registerDialog, registerMenuEntry, showDialog } from '../../app/slots.js';
import type { Bridge, DesktopInfo } from '../../platform/tauri.js';
import { diskFile } from '../../platform/tauri.js';
import { committedBoard } from '../../state/board.js';
import { nativeReducedTransparency, screen } from '../../state/ui.js';
import { setFileOpener } from '../incoming/index.js';
import { registerAboutRow } from '../install/index.js';
import { desktopFiles, edited, link, recent } from './files.js';
import { windowTitle } from './links.js';
import { startMenu } from './menu.js';
import { checkOnStartup, UpdatesDialog } from './updates.js';

/**
 * Problems the page ran into (errors, refused requests). In a self-test the shell starts the
 * list before the page loads (selftest.rs); this is where the report reads it.
 */
export function pageProblems(): string[] {
  return (window as unknown as { __talcmapProblems?: string[] }).__talcmapProblems ?? [];
}

/** Notes a step for the self-test's report, so a start that stalls can say where. */
export function trail(step: string): void {
  (window as unknown as { __talcmapTrail?: string[] }).__talcmapTrail?.push(step);
}

/** Names of the files that arrived from outside since the app started, in order. */
export const arrived: string[] = [];

const OS_NAMES: Record<string, string> = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };

/** Starts the desktop features. Call once, after the first screen is up. */
export async function startDesktop(bridge: Bridge): Promise<void> {
  try {
    await start(bridge);
  } catch (error) {
    // In a self-test, a start that fails is the result. (Otherwise the shell refuses this.)
    const why = error instanceof Error ? error.message : String(error);
    const report = { ok: false, error: `The desktop features did not start: ${why}` };
    await bridge.invoke('selftest_finish', { report }).catch(() => undefined);
    throw error;
  }
}

async function start(bridge: Bridge): Promise<void> {
  trail('desktop: starting');
  const info = await bridge.invoke<DesktopInfo>('app_info');
  const mac = info.os === 'macos';
  document.documentElement.dataset.desktop = info.os;
  if (mac) {
    nativeReducedTransparency.value = info.reduceTransparency;
    window.addEventListener('focus', () => {
      void bridge
        .invoke<DesktopInfo>('app_info')
        .then((current) => {
          nativeReducedTransparency.value = current.reduceTransparency;
        })
        .catch(() => undefined);
    });
  }
  const inEditor = (): boolean => screen.value === 'editor';

  // ----- files -----
  const files = desktopFiles(bridge);
  setFileOpener((list) => files.open(list));

  const existingNew = command('board.new');
  if (existingNew) registerCommand({ ...existingNew, shortcut: 'Mod+N' });
  registerCommand({
    id: 'board.open-file',
    title: 'Open a board file…',
    group: 'Board',
    icon: 'upload',
    shortcut: 'Mod+O',
    run: () => files.pick(),
  });
  registerCommand({
    id: 'file.save',
    title: 'Save',
    group: 'File',
    icon: 'down',
    shortcut: 'Mod+S',
    inFields: true,
    when: inEditor,
    run: async () => void (await files.save()),
  });
  registerCommand({
    id: 'file.save-as',
    title: 'Save As…',
    group: 'File',
    icon: 'down',
    shortcut: 'Shift+Mod+S',
    inFields: true,
    when: inEditor,
    run: async () => void (await files.saveAs()),
  });
  registerCommand({
    id: 'file.reveal',
    title: mac ? 'Show in Finder' : 'Show in Explorer',
    group: 'File',
    when: () => inEditor() && link.value !== null,
    run: () => files.reveal(),
  });
  registerMenuEntry({ menu: 'board', command: 'file.save', order: 32, group: 'boards' });
  registerMenuEntry({ menu: 'board', command: 'file.save-as', order: 34, group: 'boards' });

  // ----- the app -----
  const settings = command('app.settings');
  if (settings) registerCommand({ ...settings, shortcut: 'Mod+,', inFields: true });
  registerDialog({
    id: 'updates',
    title: 'Updates',
    render: (_props, close) => <UpdatesDialog bridge={bridge} info={info} close={close} />,
  });
  registerCommand({
    id: 'app.check-updates',
    title: 'Check for Updates…',
    group: 'App',
    run: () => void showDialog('updates'),
  });
  const quit = async (): Promise<void> => {
    if (await files.settle()) await bridge.invoke('app_quit');
  };
  registerCommand({
    id: 'app.quit',
    title: mac ? 'Quit Talcmap' : 'Exit',
    group: 'App',
    // Control+Q is not a Windows habit; Alt+F4 closes the window there.
    ...(mac ? { shortcut: 'Mod+Q' } : {}),
    inFields: true,
    run: quit,
  });
  registerAboutRow('desktop', () => (
    <>
      <div class="t-fact">
        <span>App</span>
        <b>
          {OS_NAMES[info.os] ?? info.os}, {info.arch}
        </b>
      </div>
      <div class="t-fact">
        <span>Updates</span>
        <b>{info.updater ? 'See Updates' : 'Not switched on'}</b>
      </div>
    </>
  ));

  // ----- the window -----
  let lastWindow: { title: string; edited: boolean; path: string | null } | undefined;
  effect(() => {
    const editor = screen.value === 'editor';
    const current = editor ? link.value : null;
    const title = windowTitle({
      board: editor ? committedBoard.value.title : null,
      file: current?.name,
      edited: edited.value,
      mac,
    });
    // Board edits can fire continuously while drawing. Only cross the native
    // bridge when the title, dirty flag or represented file actually changes.
    const next = { title, edited: edited.value, path: current?.path ?? null };
    if (
      lastWindow?.title === next.title &&
      lastWindow.edited === next.edited &&
      lastWindow.path === next.path
    )
      return;
    lastWindow = next;
    void bridge.invoke('window_set', next).catch(() => {
      if (lastWindow === next) lastWindow = undefined;
    });
  });
  await bridge.listen('talcmap:close-requested', () => {
    void (async () => {
      await bridge.invoke('window_close_ack');
      if (await files.settle()) await bridge.invoke('window_close');
    })();
  });

  // ----- the menu bar -----
  const menu = await startMenu(bridge, mac, {
    recent: () => recent.value,
    openRecent: (index) => void files.openRecent(index),
    clearRecent: () => void files.clearRecent(),
  });

  // ----- files that arrive: double-clicked, dropped on the window or the Dock -----
  interface Arrived {
    path: string;
    name: string;
  }
  const arrive = (list: Arrived[]): Promise<void> => {
    arrived.push(...list.map((file) => file.name));
    trail(`arrived: ${list.map((file) => file.name).join(', ') || 'nothing'}`);
    return files.open(list.map((file) => diskFile(bridge, file)));
  };
  await bridge.listen<Arrived[]>('talcmap:open-files', (list) => void arrive(list));
  const waiting = arrive(await bridge.invoke<Arrived[]>('files_take_pending'));

  trail('desktop: started');
  void checkOnStartup(bridge, info);
  if (info.selfTest) {
    await waiting;
    trail('self-test: starting');
    const { runSelfTest } = await import('./selftest.js');
    await runSelfTest({ bridge, info, files, menu });
  }
}
