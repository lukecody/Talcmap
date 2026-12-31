// The desktop app's logic that needs no desktop: the stamp shared with the shell, how a file
// being opened is treated, the window title, the menu bar built from the command registry, and
// the Platform talking to a stand-in for the shell.

import { beforeAll, describe, expect, it } from 'vitest';
import { commands } from '../src/app/commands';
import type { FileLink } from '../src/features/desktop/links';
import {
  decideOpen,
  linkForPath,
  readLink,
  windowTitle,
  writeLink,
} from '../src/features/desktop/links';
import type { MenuCommand, MenuNode } from '../src/features/desktop/menu';
import { accelerator, buildMenu, menuItems } from '../src/features/desktop/menu';
import { checkOnStartup, updateMessage } from '../src/features/desktop/updates';
import { setPlatform } from '../src/platform/index';
import { memoryPlatform, memoryStore } from '../src/platform/memory';
import { TALC_FILE } from '../src/platform/platform';
import { stampOf } from '../src/platform/stamp';
import type { Bridge } from '../src/platform/tauri';
import { diskFiles, tauriPlatform } from '../src/platform/tauri';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('stamp', () => {
  it('matches the shell (the same values are asserted in files.rs)', () => {
    expect(stampOf(bytes(''))).toBe('0-811c9dc5');
    expect(stampOf(bytes('a'))).toBe('1-e40c292c');
    expect(stampOf(bytes('talcmap'))).toBe('7-8ba96e47');
    expect(stampOf(bytes('Ünïcödé ✓'))).toBe('f-4dec1269');
  });
});

describe('opening a file', () => {
  const link: FileLink = { path: '/p/plan.talc', name: 'plan.talc', stamp: 's1', modified: 't1' };

  it('adds a file it has not seen', () => {
    expect(decideOpen({ link: null, fileStamp: 's1', libraryModified: null })).toBe('add');
  });
  it('adds it again when the linked board was deleted', () => {
    expect(decideOpen({ link, fileStamp: 's1', libraryModified: null })).toBe('add');
  });
  it('shows the board it has when the file is unchanged, edits and all', () => {
    expect(decideOpen({ link, fileStamp: 's1', libraryModified: 't1' })).toBe('show');
    expect(decideOpen({ link, fileStamp: 's1', libraryModified: 't2' })).toBe('show');
  });
  it('takes the file when only the file changed', () => {
    expect(decideOpen({ link, fileStamp: 's2', libraryModified: 't1' })).toBe('replace');
  });
  it('keeps both when both changed', () => {
    expect(decideOpen({ link, fileStamp: 's2', libraryModified: 't2' })).toBe('add-unlink');
  });

  it('links one board to one file', async () => {
    const store = memoryStore();
    await writeLink(store, 'b1', link);
    expect(await readLink(store, 'b1')).toEqual(link);
    expect((await linkForPath(store, '/p/plan.talc'))?.boardId).toBe('b1');
    await writeLink(store, 'b2', { ...link, stamp: 's2' });
    expect(await readLink(store, 'b1')).toBeNull();
    expect((await linkForPath(store, '/p/plan.talc'))?.boardId).toBe('b2');
    expect(await linkForPath(store, '/p/other.talc')).toBeNull();
  });
});

describe('window title', () => {
  it('is the app name on the home screen', () => {
    expect(windowTitle({ board: null, edited: false, mac: true })).toBe('Talcmap');
  });
  it('names the board and its file', () => {
    expect(windowTitle({ board: 'Op HERON', edited: true, mac: true })).toBe('Op HERON');
    expect(windowTitle({ board: 'Op HERON', file: 'heron.talc', edited: true, mac: true })).toBe(
      'Op HERON — heron.talc',
    );
  });
  it('marks unsaved changes in the title where there is no dot for it', () => {
    expect(windowTitle({ board: 'Op HERON', file: 'heron.talc', edited: true, mac: false })).toBe(
      '• Op HERON — heron.talc · Talcmap',
    );
    expect(windowTitle({ board: 'Op HERON', edited: false, mac: false })).toBe(
      'Op HERON · Talcmap',
    );
  });
});

describe('accelerators', () => {
  it('binds shortcuts that hold Mod', () => {
    expect(accelerator('Mod+Z')).toBe('CmdOrCtrl+Z');
    expect(accelerator('Shift+Mod+Z')).toBe('Shift+CmdOrCtrl+Z');
    expect(accelerator(['Shift+Mod+Z', 'Mod+Y'])).toBe('Shift+CmdOrCtrl+Z');
    expect(accelerator('Mod+,')).toBe('CmdOrCtrl+,');
    expect(accelerator('Alt+Mod+ArrowRight')).toBe('Alt+CmdOrCtrl+Right');
    expect(accelerator('Mod+Plus')).toBe('CmdOrCtrl+Plus');
  });
  it('leaves bare keys to the page', () => {
    expect(accelerator('V')).toBeUndefined();
    expect(accelerator(['Delete', 'Backspace'])).toBeUndefined();
    expect(accelerator(undefined)).toBeUndefined();
  });
  it('takes the first Mod shortcut of several', () => {
    expect(accelerator(['Plus', 'Mod+='])).toBe('CmdOrCtrl+=');
  });
});

describe('menu bar', () => {
  let registry: MenuCommand[] = [];
  const desktopOnly: MenuCommand[] = [
    { id: 'file.save', title: 'Save', group: 'File', shortcut: 'Mod+S', enabled: true },
    {
      id: 'file.save-as',
      title: 'Save As…',
      group: 'File',
      shortcut: 'Shift+Mod+S',
      enabled: true,
    },
    { id: 'file.reveal', title: 'Show in Finder', group: 'File', enabled: false },
    { id: 'app.check-updates', title: 'Check for Updates…', group: 'App', enabled: true },
    { id: 'app.quit', title: 'Quit Talcmap', group: 'App', shortcut: 'Mod+Q', enabled: true },
  ];
  beforeAll(async () => {
    // The real registry: every feature registers its commands on import.
    await import('../src/features/index');
    registry = [
      ...commands().map((c) => ({
        id: c.id,
        title: c.title,
        group: c.group,
        shortcut: c.shortcut,
        palette: c.palette,
        enabled: true,
      })),
      ...desktopOnly,
    ];
  });
  const labels = (nodes: MenuNode[]): string[] =>
    nodes.map((n) => (n.kind === 'submenu' ? n.label : ''));
  const top = (nodes: MenuNode[], label: string): MenuNode[] => {
    const menu = nodes.find((n) => n.kind === 'submenu' && n.label === label);
    return menu?.kind === 'submenu' ? menu.items : [];
  };
  const ids = (nodes: MenuNode[]): string[] =>
    nodes.map((n) =>
      n.kind === 'item'
        ? n.id
        : n.kind === 'native'
          ? `@${n.role}`
          : n.kind === 'separator'
            ? '-'
            : `>${n.label}`,
    );

  it('has the Mac menus, app menu first', () => {
    const menu = buildMenu({ commands: registry, mac: true, recent: [] });
    expect(labels(menu)).toEqual([
      'Talcmap',
      'File',
      'Edit',
      'View',
      'Board',
      'Tools',
      'Window',
      'Help',
    ]);
    expect(ids(top(menu, 'Talcmap'))).toEqual([
      'app.about',
      '-',
      'app.settings',
      'app.check-updates',
      '-',
      '@services',
      '-',
      '@hide',
      '@hide-others',
      '@show-all',
      '-',
      'app.quit',
    ]);
  });

  it('puts About, Settings and Exit where Windows has them', () => {
    const menu = buildMenu({ commands: registry, mac: false, recent: [] });
    expect(labels(menu)).toEqual(['File', 'Edit', 'View', 'Board', 'Tools', 'Window', 'Help']);
    expect(ids(top(menu, 'File')).slice(-3)).toEqual(['app.settings', '-', 'app.quit']);
    expect(ids(top(menu, 'Help'))).toContain('app.about');
    expect(ids(top(menu, 'Help'))).toContain('app.check-updates');
  });

  it('places every command exactly once', () => {
    for (const mac of [true, false]) {
      const menu = buildMenu({ commands: registry, mac, recent: [] });
      const placed: string[] = [];
      const walk = (nodes: MenuNode[]): void => {
        for (const n of nodes) {
          if (n.kind === 'item') placed.push(n.id);
          else if (n.kind === 'submenu') walk(n.items);
        }
      };
      walk(menu);
      const expected = registry
        .filter((c) => c.palette !== false && c.id !== 'app.install' && c.id !== 'app.update')
        .map((c) => c.id);
      expect(placed.filter((id) => !id.startsWith('recent:')).sort()).toEqual([...expected].sort());
    }
  });

  it('has File and Edit in the usual order', () => {
    const menu = buildMenu({ commands: registry, mac: true, recent: [] });
    expect(ids(top(menu, 'File')).slice(0, 7)).toEqual([
      'board.new',
      'board.open-file',
      '>Open Recent',
      '-',
      'file.save',
      'file.save-as',
      'file.reveal',
    ]);
    expect(ids(top(menu, 'Edit')).slice(0, 7)).toEqual([
      'edit.undo',
      'edit.redo',
      '-',
      '@cut',
      '@copy',
      '@paste',
      '@select-all',
    ]);
  });

  it('gives commands their shortcuts, each once, and never a system one', () => {
    const menu = buildMenu({ commands: registry, mac: true, recent: [] });
    const items = menuItems(menu);
    expect(items.get('edit.undo')?.accelerator).toBe('CmdOrCtrl+Z');
    expect(items.get('file.save')?.accelerator).toBe('CmdOrCtrl+S');
    expect(items.get('board.open-file')?.accelerator).toBe('CmdOrCtrl+O');
    const keys = [...items.values()].flatMap((i) => (i.accelerator ? [i.accelerator] : []));
    expect(new Set(keys).size).toBe(keys.length);
    const clash = buildMenu({
      commands: [
        { id: 'x.copy', title: 'Copy item', group: 'Edit', shortcut: 'Mod+C', enabled: true },
      ],
      mac: true,
      recent: [],
    });
    expect(menuItems(clash).get('x.copy')?.accelerator).toBeUndefined();
  });

  it('lists recent files and a way to clear them', () => {
    const recent = [
      { path: '/a/one.talc', name: 'one.talc' },
      { path: '/a/two.talc', name: 'two.talc' },
    ];
    const menu = buildMenu({ commands: registry, mac: true, recent });
    const sub = top(menu, 'File').find((n) => n.kind === 'submenu' && n.label === 'Open Recent');
    expect(sub?.kind === 'submenu' ? ids(sub.items) : []).toEqual([
      'recent:0',
      'recent:1',
      '-',
      'recent:clear',
    ]);
  });

  it('puts a command of an unknown group in the Board menu', () => {
    const menu = buildMenu({
      commands: [
        ...registry,
        { id: 'maps.download', title: 'Download map', group: 'Maps', enabled: true },
      ],
      mac: true,
      recent: [],
    });
    expect(ids(top(menu, 'Board'))).toContain('maps.download');
  });

  it('carries the enabled state', () => {
    const menu = buildMenu({ commands: registry, mac: true, recent: [] });
    expect(menuItems(menu).get('file.reveal')?.enabled).toBe(false);
    expect(menuItems(menu).get('file.save')?.enabled).toBe(true);
  });
});

describe('updates', () => {
  it('only checks on opted-in normal launches and tolerates an offline desktop', async () => {
    const host = memoryPlatform();
    setPlatform(host);
    const calls: string[] = [];
    const bridge: Bridge = {
      invoke(command) {
        calls.push(command);
        return Promise.reject(new Error('offline'));
      },
      listen() {
        return Promise.resolve(() => undefined);
      },
    };
    const normal = { updater: true, selfTest: false };
    await checkOnStartup(bridge, normal);
    await host.storage.set('desktop.checkUpdatesOnStart', true);
    await checkOnStartup(bridge, { ...normal, selfTest: true });
    await checkOnStartup(bridge, { ...normal, updater: false });
    expect(calls).toEqual([]);
    await checkOnStartup(bridge, normal);
    await host.storage.set('desktop.checkUpdatesOnStart', false);
    await checkOnStartup(bridge, normal);
    expect(calls).toEqual(['update_check']);
  });

  it('says plainly when updates are off', () => {
    expect(updateMessage({ status: 'disabled' }, { repository: '' })).toContain(
      'talcmap.com/download',
    );
    expect(updateMessage({ status: 'disabled' }, { repository: 'example/project' })).toBe(
      'Updates are not switched on in this build. New versions are at github.com/example/project/releases.',
    );
  });
});

describe('the desktop platform', () => {
  /** A stand-in for the shell: files in memory, every call recorded. */
  function fakeShell(): {
    bridge: Bridge;
    calls: { command: string; args: unknown; headers?: Record<string, string> }[];
    disk: Map<string, Uint8Array>;
  } {
    const disk = new Map<string, Uint8Array>();
    const calls: { command: string; args: unknown; headers?: Record<string, string> }[] = [];
    const bridge: Bridge = {
      invoke<T>(
        command: string,
        args?: Record<string, unknown> | Uint8Array,
        options?: { headers: Record<string, string> },
      ): Promise<T> {
        calls.push({ command, args, ...(options ? { headers: options.headers } : {}) });
        const reply = (value: unknown): Promise<T> => Promise.resolve(value as T);
        if (command === 'files_pick_open')
          return reply({ path: '/docs/Op ✓.talc', name: 'Op ✓.talc' });
        if (command === 'files_pick_save')
          return reply({ path: '/docs/saved.talc', name: 'saved.talc' });
        if (command === 'files_read') {
          const file = disk.get((args as { path: string }).path);
          return file ? reply(file.buffer.slice(0)) : Promise.reject(new Error('missing'));
        }
        if (command === 'files_write') {
          const path = decodeURIComponent(options?.headers['x-talcmap-path'] ?? '');
          const expect = options?.headers['x-talcmap-expect'];
          const now = disk.get(path);
          if (expect && now && stampOf(now) !== expect) return reply({ result: 'changed' });
          disk.set(path, args as Uint8Array);
          return reply({ result: 'written', stamp: stampOf(args as Uint8Array) });
        }
        if (command === 'copy_text') return reply(null);
        return Promise.reject(new Error(`unexpected ${command}`));
      },
      listen: () => Promise.resolve(() => undefined),
    };
    return { bridge, calls, disk };
  }

  it('opens a picked file with its path', async () => {
    const shell = fakeShell();
    shell.disk.set('/docs/Op ✓.talc', bytes('{"hello":1}'));
    const p = tauriPlatform(shell.bridge, 'https://talcmap.com/app/');
    const file = await p.openFile([TALC_FILE]);
    expect(file?.path).toBe('/docs/Op ✓.talc');
    expect(await file?.text()).toBe('{"hello":1}');
    expect(shell.calls[0]).toEqual({
      command: 'files_pick_open',
      args: { filters: [{ name: 'Talcmap board', extensions: ['talc', 'json'] }] },
    });
    expect(p.id).toBe('tauri');
    expect(p.appUrl()).toBe('https://talcmap.com/app/');
  });

  it('saves through the save dialog, with one extension', async () => {
    const shell = fakeShell();
    const p = tauriPlatform(shell.bridge, '');
    expect(await p.saveFile({ name: 'x.talc', type: TALC_FILE, data: 'abc' })).toBe('saved.talc');
    expect(shell.calls[0]?.args).toEqual({
      name: 'x.talc',
      filters: [{ name: 'Talcmap board', extensions: ['talc'] }],
    });
    expect(new TextDecoder().decode(shell.disk.get('/docs/saved.talc'))).toBe('abc');
  });

  it('sends the path in an encoded header and refuses to overwrite a changed file', async () => {
    const shell = fakeShell();
    const files = diskFiles(shell.bridge);
    const first = await files.write('/docs/Op ✓.talc', 'one');
    expect(first).toEqual({ ok: true, stamp: stampOf(bytes('one')) });
    expect(shell.calls[0]?.headers?.['x-talcmap-path']).toBe('%2Fdocs%2FOp%20%E2%9C%93.talc');
    shell.disk.set('/docs/Op ✓.talc', bytes('changed elsewhere'));
    const second = await files.write('/docs/Op ✓.talc', 'two', { expect: stampOf(bytes('one')) });
    expect(second).toMatchObject({ ok: false, reason: 'changed' });
    expect(new TextDecoder().decode(shell.disk.get('/docs/Op ✓.talc'))).toBe('changed elsewhere');
    const read = await files.read('/docs/Op ✓.talc');
    expect(read.name).toBe('Op ✓.talc');
    expect(read.stamp).toBe(stampOf(bytes('changed elsewhere')));
  });

  it.each(['C:\\Users\\Test User\\Documents', '\\\\server\\share'])(
    'round-trips a Windows board under %s without changing its path',
    async (folder) => {
      const shell = fakeShell();
      const files = diskFiles(shell.bridge);
      const path = folder + '\\Op 50% ✓.talc';
      expect((await files.write(path, 'first')).ok).toBe(true);
      expect(shell.disk.has(path)).toBe(true);
      const file = await files.read(path);
      expect(file.name).toBe('Op 50% ✓.talc');
      expect(file.path).toBe(path);
      expect(await file.text()).toBe('first');
      expect((await files.write(path, 'second', { expect: file.stamp })).ok).toBe(true);
      expect(await (await files.read(path)).text()).toBe('second');
    },
  );

  it('reports a failed copy as false', async () => {
    const shell = fakeShell();
    const p = tauriPlatform(shell.bridge, '');
    expect(await p.copyText('x')).toBe(true);
    const broken = tauriPlatform(
      { ...shell.bridge, invoke: () => Promise.reject(new Error('no')) },
      '',
    );
    expect(await broken.copyText('x')).toBe(false);
  });
});
