// The platform's pure parts: the service worker's file list, install detection, sizes, and
// spotting board links in pasted text.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { precacheList, precacheVersion, skipped, workerSource } from '../build/pwa-plugin.js';
import { boardLinkIn, isBoardFile } from '../src/features/incoming/index.js';
import '../src/features/exports/index.js';
import { appleKind, formatBytes } from '../src/platform/install.js';
import { fetchBytes } from '../src/platform/web.js';

describe('service worker file list', () => {
  const build = (files: Record<string, string>): string => {
    const dir = mkdtempSync(join(tmpdir(), 'talcmap-sw-'));
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    return dir;
  };

  it('lists every file of the build but the worker, maps and install icons', () => {
    const dir = build({
      'index.html': '<html>',
      'assets/app-abc.js': 'js',
      'assets/app-abc.js.map': '{}',
      'assets/font.woff2': 'font',
      'icons/icon-512.png': 'png',
      'manifest.webmanifest': '{}',
      'sw.js': 'old worker',
      '.DS_Store': 'x',
    });
    const list = precacheList(dir);
    expect(list.map(([path]) => path)).toEqual([
      'assets/app-abc.js',
      'assets/font.woff2',
      'index.html',
      'manifest.webmanifest',
    ]);
    for (const [, revision] of list) expect(revision).toMatch(/^[0-9a-f]{16}$/);
    expect(skipped('sw.js')).toBe(true);
    expect(skipped('assets/x.js')).toBe(false);
  });

  it('gives a new version when any file changes, and the same one when none does', () => {
    const files = { 'index.html': '<html>', 'assets/a.js': 'one' };
    const first = precacheVersion(precacheList(build(files)));
    expect(precacheVersion(precacheList(build(files)))).toBe(first);
    expect(precacheVersion(precacheList(build({ ...files, 'assets/a.js': 'two' })))).not.toBe(
      first,
    );
  });

  it('writes the list in front of the worker code', () => {
    const list = [['index.html', 'abc']] as const;
    const source = workerSource(list, 'assets', 'run();');
    expect(source).toContain(`const VERSION = "${precacheVersion(list)}";`);
    expect(source).toContain('const ASSETS = "assets/";');
    expect(source).toContain('const PRECACHE = [["index.html","abc"]];');
    expect(source.endsWith('run();')).toBe(true);
  });
});

describe('install detection', () => {
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  const MAC_SAFARI =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
  const MAC_CHROME =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

  it('tells iPhone, iPad and Safari on a Mac apart', () => {
    expect(appleKind(IPHONE, 'iPhone', 5)).toBe('ios');
    // iPadOS asks for the desktop site: it says it is a Mac, but it has a touch screen.
    expect(appleKind(MAC_SAFARI, 'MacIntel', 5)).toBe('ios');
    expect(appleKind(MAC_SAFARI, 'MacIntel', 0)).toBe('mac-safari');
    expect(appleKind(MAC_CHROME, 'MacIntel', 0)).toBeNull();
    expect(appleKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/140.0', 'Win32', 0)).toBe(
      null,
    );
  });

  it('writes sizes as people read them', () => {
    expect(formatBytes(300)).toBe('1 KB');
    expect(formatBytes(820 * 1024)).toBe('820 KB');
    expect(formatBytes(3.44 * 1024 * 1024)).toBe('3.4 MB');
    expect(formatBytes(48 * 1024 * 1024)).toBe('48 MB');
    expect(formatBytes(1.25 * 1024 ** 3)).toBe('1.3 GB');
  });
});

describe('things arriving from outside', () => {
  it('spots a board link in pasted text, and nothing else', () => {
    expect(boardLinkIn('https://talcmap.com/app/#board=zAbC-_9')).toBe('board=zAbC-_9');
    expect(boardLinkIn('  #board=jQQ  \n')).toBe('board=jQQ');
    expect(boardLinkIn('board=zAAA')).toBe('board=zAAA');
    expect(boardLinkIn('see https://talcmap.com/app/#board=zAAA for the plan')).toBeNull();
    expect(boardLinkIn('keyboard=zAAA')).toBeNull();
    expect(boardLinkIn('B Coy moves at 0600')).toBeNull();
    expect(boardLinkIn('')).toBeNull();
  });

  it('knows which dropped files are boards', () => {
    expect(isBoardFile('Plan.TALC')).toBe(true);
    expect(isBoardFile('plan.json')).toBe(true);
    expect(isBoardFile('notes.txt')).toBe(false);
  });
});

describe('fetchBytes in a browser', () => {
  it('resolves to the bytes, and rejects on a bad status', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = ((url: string) =>
      Promise.resolve(
        url.endsWith('/ok')
          ? new Response(new Uint8Array([1, 2, 3]))
          : new Response('no', { status: 404, statusText: 'Not Found' }),
      )) as typeof fetch;
    try {
      expect([...(await fetchBytes('https://tiles.example/ok'))]).toEqual([1, 2, 3]);
      await expect(fetchBytes('https://tiles.example/missing')).rejects.toThrow('404');
    } finally {
      globalThis.fetch = real;
    }
  });
});
