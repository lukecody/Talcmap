// The board library and settings over a key-value store: in memory, and in a real IndexedDB
// implementation (fake-indexeddb), as the web platform uses it.

import { createBoard, seedBoard } from '@talcmap/core';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { memoryStore } from '../src/platform/memory.js';
import type { KeyValueStore } from '../src/platform/index.js';
import { indexedDbStore, safeStore } from '../src/platform/web.js';
import { createLibrary, entries } from '../src/state/library.js';
import { loadSettings, registerSetting, setSetting, setting } from '../src/state/settings.js';

// A browser has this as a global; Node does not.
(globalThis as { IDBKeyRange?: unknown }).IDBKeyRange ??= IDBKeyRange;

const stores: [string, () => KeyValueStore][] = [
  ['memory', () => memoryStore()],
  ['IndexedDB', () => indexedDbStore(new IDBFactory(), 'talcmap-test')],
];

describe.each(stores)('key-value store (%s)', (_name, make) => {
  it('sets, gets, lists by prefix and deletes', async () => {
    const store = make();
    expect(await store.get('a/1')).toBeUndefined();
    await store.set('a/1', { n: 1 });
    await store.set('a/2', { n: 2 });
    await store.set('b/1', 'other');
    expect(await store.get('a/1')).toEqual({ n: 1 });
    const rows = await store.list<{ n: number }>('a/');
    expect(rows.map((r) => r.key).sort()).toEqual(['a/1', 'a/2']);
    expect(rows.map((r) => r.value.n).sort()).toEqual([1, 2]);
    await store.delete('a/1');
    expect(await store.get('a/1')).toBeUndefined();
    expect(await store.list('a/')).toHaveLength(1);
    expect(await store.get('b/1')).toBe('other');
  });

  it('hands back copies, not the stored object', async () => {
    const store = make();
    const value = { list: [1, 2] };
    await store.set('k', value);
    value.list.push(3);
    expect(await store.get('k')).toEqual({ list: [1, 2] });
  });
});

describe.each(stores)('library (%s)', (_name, make) => {
  it('seeds the demo board on the first run only', async () => {
    const store = make();
    const library = createLibrary(store);
    const demo = await library.seedOnFirstRun();
    expect(demo?.title).toBe('Exercise IRON KESTREL');
    expect(await library.seedOnFirstRun()).toBeNull();
    expect(await library.refresh()).toHaveLength(1);
    // A second library over the same storage (a reload) sees the same thing.
    const again = createLibrary(store);
    expect(await again.seedOnFirstRun()).toBeNull();
    const loaded = await again.load(demo!.id);
    expect(loaded).toEqual(demo);
  });

  it('does not bring the demo back after the user deleted it', async () => {
    const library = createLibrary(make());
    const demo = (await library.seedOnFirstRun())!;
    await library.remove(demo.id);
    expect(await library.seedOnFirstRun()).toBeNull();
    expect(await library.refresh()).toHaveLength(0);
  });

  it('saves, lists newest first, renames, duplicates and removes', async () => {
    const library = createLibrary(make());
    const old = createBoard({ id: 'b-old', title: 'Old', now: '2026-01-01T00:00:00.000Z' });
    const recent = createBoard({ id: 'b-new', title: 'New', now: '2026-06-01T00:00:00.000Z' });
    await library.save(old);
    await library.save(recent);
    expect((await library.refresh()).map((e) => e.title)).toEqual(['New', 'Old']);
    expect(entries.value.map((e) => e.id)).toEqual(['b-new', 'b-old']);
    expect(entries.value[0]).toMatchObject({ items: 0, phases: 1 });

    await library.rename('b-old', '  Older  ');
    expect((await library.load('b-old'))!.title).toBe('Older');
    // Renaming counts as a change, so it moves to the top.
    expect(entries.value[0]!.id).toBe('b-old');
    await library.rename('b-old', '   ');
    expect((await library.load('b-old'))!.title).toBe('Older');

    const copy = (await library.duplicate('b-new'))!;
    expect(copy.title).toBe('New copy');
    expect(copy.id).not.toBe('b-new');
    expect(await library.refresh()).toHaveLength(3);
    expect(await library.duplicate('missing')).toBeNull();

    const removed = await library.remove(copy.id);
    expect(removed).toEqual(copy);
    expect(await library.load(copy.id)).toBeNull();
    expect(entries.value.map((e) => e.id)).not.toContain(copy.id);
    // Undo of a delete is a save of what `remove` returned.
    await library.save(removed!);
    expect(await library.load(copy.id)).toEqual(copy);
  });

  it('gives an incoming board a new id rather than overwrite one', async () => {
    const library = createLibrary(make());
    const demo = seedBoard();
    const first = await library.add(demo);
    const second = await library.add({ ...demo, title: 'From a file' });
    expect(first.id).toBe(demo.id);
    expect(second.id).not.toBe(demo.id);
    expect((await library.load(demo.id))!.title).toBe('Exercise IRON KESTREL');
    expect((await library.load(second.id))!.title).toBe('From a file');
  });

  it('remembers the board that was open, and forgets it when it is removed', async () => {
    const library = createLibrary(make());
    const board = createBoard({ id: 'b1' });
    await library.save(board);
    expect(await library.lastOpened()).toBeNull();
    await library.setLastOpened('b1');
    expect(await library.lastOpened()).toBe('b1');
    await library.remove('b1');
    expect(await library.lastOpened()).toBeNull();
  });

  it('returns null for a stored value that is not a board', async () => {
    const store = make();
    await store.set('boards/bad', { hello: 'world' });
    expect(await createLibrary(store).load('bad')).toBeNull();
    expect(await createLibrary(store).load('absent')).toBeNull();
  });

  it('keeps a preview across saves that do not redraw it', async () => {
    let drawn = 0;
    const library = createLibrary(make(), () =>
      Promise.resolve(`data:image/jpeg;base64,${++drawn}`),
    );
    const board = createBoard({ id: 'b1' });
    expect((await library.save(board)).preview).toBe('data:image/jpeg;base64,1');
    expect((await library.save({ ...board, title: 'x' }, { preview: false })).preview).toBe(
      'data:image/jpeg;base64,1',
    );
    expect(drawn).toBe(1);
    expect((await library.save(board)).preview).toBe('data:image/jpeg;base64,2');
  });

  it('still saves when the preview cannot be drawn', async () => {
    const library = createLibrary(make(), () => Promise.reject(new Error('no canvas')));
    const entry = await library.save(createBoard({ id: 'b1' }));
    expect(entry.preview).toBeUndefined();
    expect(await library.load('b1')).not.toBeNull();
  });
});

describe('settings', () => {
  it('holds defaults, saves changes and reads them back', async () => {
    registerSetting({
      key: 'test.units',
      label: 'Units',
      default: 'metric',
      ui: {
        kind: 'choice',
        options: [
          { value: 'metric', label: 'Metric' },
          { value: 'imperial', label: 'Imperial' },
        ],
      },
    });
    registerSetting({ key: 'test.flag', label: 'Flag', default: false, ui: { kind: 'toggle' } });
    const store = memoryStore();
    await loadSettings(store);
    expect(setting<string>('test.units').value).toBe('metric');
    setSetting('test.units', 'imperial');
    setSetting('test.flag', true);
    await Promise.resolve();
    expect(await store.get('settings/test.units')).toBe('imperial');

    // Start again from the same storage.
    setting<string>('test.units').value = 'metric';
    setting<boolean>('test.flag').value = false;
    await loadSettings(store);
    expect(setting<string>('test.units').value).toBe('imperial');
    expect(setting<boolean>('test.flag').value).toBe(true);
  });
});

it('keeps the library and reports a failed write if storage fills up', async () => {
  const backing = memoryStore();
  await backing.set('boards/a', 'original');
  const store = safeStore(() => ({
    ...backing,
    set: () => Promise.reject(new DOMException('Storage full', 'QuotaExceededError')),
  }));
  await expect(store.set('boards/a', 'edit')).rejects.toMatchObject({ name: 'QuotaExceededError' });
  expect(store.temporary).toBe(false);
  expect(await store.get('boards/a')).toBe('original');
});

it('flags temporary storage when IndexedDB is unavailable at startup', async () => {
  const store = safeStore(() => {
    throw new Error('blocked');
  });
  await store.set('boards/a', 'edit');
  expect(store.temporary).toBe(true);
  expect(await store.get('boards/a')).toBe('edit');
});
