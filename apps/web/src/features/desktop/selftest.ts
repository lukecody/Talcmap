// The desktop app testing itself: started with --self-test, the shell shows no window, and this
// checks that the editor came up and that the bridge to the shell works end to end, by doing
// what a user would (write a board file, open it, change it, save it). The shell prints the
// report and exits. See apps/desktop/src-tauri/src/selftest.rs.

import type { Board } from '@talcmap/core';
import { createBoard, safeParseBoard, serialiseBoard, updateBoard } from '@talcmap/core';
import { commands } from '../../app/commands.js';
import { flushAutosave, library } from '../../app/session.js';
import { currentMap } from '../../map/MapView.js';
import { platform } from '../../platform/index.js';
import { stampOf } from '../../platform/stamp.js';
import type { Bridge, DesktopInfo } from '../../platform/tauri.js';
import { committedBoard, edit } from '../../state/board.js';
import { screen } from '../../state/ui.js';
import { closeAllLayers, layerOpen } from '../../ui/layer.js';
import type { DesktopFiles } from './files.js';
import { edited, link } from './files.js';
import { arrived, pageProblems, trail } from './index.js';
import type { DesktopMenu } from './menu.js';

interface Check {
  name: string;
  ok: boolean;
  detail?: string;
  elapsedMs?: number;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(test: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (test()) return true;
    await pause(50);
  }
  return test();
}

/** Runs the checks and hands the report to the shell, which exits. */
export async function runSelfTest(context: {
  bridge: Bridge;
  info: DesktopInfo;
  files: DesktopFiles;
  menu: DesktopMenu;
}): Promise<void> {
  const { bridge, info, files, menu } = context;
  const checks: Check[] = [];
  const check = async (
    name: string,
    run: () => string | boolean | Promise<string | boolean>,
  ): Promise<void> => {
    trail(`check: ${name}`);
    const started = performance.now();
    try {
      const result = await run();
      checks.push(
        typeof result === 'string' ? { name, ok: true, detail: result } : { name, ok: result },
      );
    } catch (error) {
      checks.push({
        name,
        ok: false,
        detail: error instanceof Error ? error.message : String(error),
      });
    }
    checks[checks.length - 1]!.elapsedMs = Math.round(performance.now() - started);
  };
  const disk = platform().files;
  const text = (board: Board): string => serialiseBoard(board, 1);

  await check('the editor started', () => {
    const state = screen.peek();
    return Promise.resolve(state === 'loading' ? false : `screen: ${state}`);
  });
  await check('the desktop platform is in use', () =>
    Promise.resolve(platform().id === 'tauri' && !!disk ? `platform: ${platform().id}` : false),
  );
  await check('the local place index works offline', async () => {
    const { cities } = await import('../maps/cities.js');
    return (await cities('London, United Kingdom')).some((p) => p.name === 'London');
  });
  await check('storage keeps what it is given', async () => {
    const store = platform().storage;
    await store.set('selftest/a', { n: 1 });
    const back = await store.get<{ n: number }>('selftest/a');
    await store.delete('selftest/a');
    return back?.n === 1 && (await store.get('selftest/a')) === undefined;
  });
  await check('the library holds the first board', async () => {
    const list = await library().refresh();
    return list.length > 0 ? `${list.length} board(s)` : false;
  });

  if (disk) {
    const { file: path, expect } = await bridge.invoke<{ file: string; expect: string | null }>(
      'selftest_begin',
    );
    if (expect) {
      // A file passed to the app from outside (Finder's "open with", or the command line).
      await check('a file opened with the app arrives and is shown', async () => {
        const here = await until(
          () => arrived.includes(expect) && link.peek()?.name === expect,
          8000,
        );
        if (!here) throw new Error(`arrived: ${arrived.join(', ') || 'nothing'}`);
        return `${committedBoard.peek().title}, from ${expect}`;
      });
    }
    const first = updateBoard(createBoard(), { title: 'Self-test ✓' });
    let written = '';

    await check('a board file is written', async () => {
      const result = await disk.write(path, text(first));
      if (!result.ok) throw new Error(result.message);
      written = result.stamp;
      return `stamp ${written}`;
    });
    await check('the shell and the page agree on the stamp', () =>
      Promise.resolve(stampOf(new TextEncoder().encode(text(first))) === written),
    );
    await check('the file reads back the same', async () => {
      const file = await disk.read(path);
      return (await file.text()) === text(first) && file.stamp === written;
    });
    await check('a file changed elsewhere is not overwritten', async () => {
      const result = await disk.write(path, 'x', { expect: '0-00000000' });
      return !result.ok && result.reason === 'changed';
    });
    await check('a file the user did not choose is refused', async () => {
      try {
        await (await disk.read(`${path}.other`)).bytes();
        return false;
      } catch {
        return true;
      }
    });
    await check('opening the file shows the board, linked to it', async () => {
      await files.open([await disk.read(path)]);
      await until(() => link.peek()?.path === path, 3000);
      return (
        screen.peek() === 'editor' &&
        committedBoard.peek().title === 'Self-test ✓' &&
        link.peek()?.path === path &&
        !edited.peek()
      );
    });
    await check('an edit goes to the library, not to the file', async () => {
      edit((board) => updateBoard(board, { title: 'Self-test, edited' }));
      await flushAutosave();
      const stored = await library().load(committedBoard.peek().id);
      const onDisk = await (await disk.read(path)).text();
      return edited.peek() && stored?.title === 'Self-test, edited' && onDisk === text(first);
    });
    await check('Save writes the board back to its file', async () => {
      if (!(await files.save())) return false;
      const parsed = safeParseBoard(JSON.parse(await (await disk.read(path)).text()));
      return parsed.ok && parsed.board.title === 'Self-test, edited' && !edited.peek();
    });
    await check('the file is in the recent list', async () =>
      (await disk.recent()).some((file) => file.path === path),
    );
  }

  // The clipboard is left alone: it is the user's, and a test must not overwrite it.
  await check('the menu bar is built from the commands', async () => {
    await menu.settled();
    const count = menu.count();
    return count > 10 ? `${count} items from ${commands().length} commands` : false;
  });
  await check('choosing a menu item runs its command', async () => {
    closeAllLayers();
    await bridge.invoke('selftest_emit', { event: 'talcmap:menu', payload: 'app.about' });
    const opened = await until(() => layerOpen.peek(), 3000);
    closeAllLayers();
    return opened;
  });
  await check('update configuration', async () => {
    if (info.updater) return 'Signed updates enabled';
    const result = await bridge.invoke<{ status: string }>('update_check');
    return result.status === 'disabled';
  });
  // The map needs its worker and WebGL, both subject to the window's security policy. With no
  // window showing the page gets no animation frames: the shell stands in for them in a
  // self-test (selftest.rs), and each drawing is asked for here.
  await check('the map draws', async () => {
    const drawn = await until(() => {
      const map = currentMap();
      map?.redraw();
      return map?.loaded() === true;
    }, 20_000);
    const map = currentMap();
    const canvas = map?.getCanvas();
    const size = canvas ? `${canvas.width} x ${canvas.height} px` : 'no canvas';
    if (drawn) return size;
    const probe = document.createElement('canvas').getContext('webgl2');
    throw new Error(
      `map ${map ? 'made' : 'missing'}, ${size}, style ${map?.isStyleLoaded() ? 'loaded' : 'not loaded'}, ` +
        `tiles ${map?.areTilesLoaded() ? 'loaded' : 'not loaded'}, WebGL2 ${probe ? 'available' : 'unavailable'}, ` +
        `window ${innerWidth} x ${innerHeight}, page ${document.visibilityState}`,
    );
  });
  await check('the floating controls render frosted glass', () => {
    if (info.reduceTransparency || matchMedia('(prefers-reduced-transparency: reduce)').matches)
      return document.querySelector('[data-glass="off"]') ? 'reduced transparency' : false;
    if (
      !CSS.supports('backdrop-filter: blur(1px)') &&
      !CSS.supports('-webkit-backdrop-filter: blur(1px)')
    )
      return 'blur unsupported';
    const selectors = ['.t-tools', '.t-phase', '.t-zoom', '.t-read > span', '.m-switch'];
    for (const selector of selectors) {
      const bar = document.querySelector(selector);
      if (!bar) throw new Error('Missing ' + selector);
      const css = getComputedStyle(bar);
      const filter =
        css.getPropertyValue('backdrop-filter') || css.getPropertyValue('-webkit-backdrop-filter');
      if (!filter.includes('blur(') || !css.backgroundColor.startsWith('rgba('))
        throw new Error(selector + ' ' + css.backgroundColor + ' ' + filter);
    }
    return selectors.length + ' control groups with blur and translucent backgrounds';
  });
  // One refusal is expected and harmless: the board parser (zod) tries `new Function` once to
  // see whether it may generate code, is told no by the security policy, and carries on.
  const expected = (problem: string): boolean => /^csp: script-src\S* blocked eval$/.test(problem);
  const problems = pageProblems().filter((problem) => !expected(problem));
  const notes = pageProblems().filter(expected);
  await check('nothing went wrong in the page', () => Promise.resolve(problems.length === 0));

  const report = {
    ok: checks.every((c) => c.ok),
    elapsedMs: Math.round(performance.now()),
    passed: checks.filter((c) => c.ok).length,
    failed: checks.filter((c) => !c.ok).length,
    checks,
    problems,
    notes,
    page: { origin: location.origin, userAgent: navigator.userAgent },
  };
  await bridge.invoke('selftest_finish', { report });
}
