// A Platform that keeps everything in memory: for tests, and as the fallback when a browser
// refuses storage (private windows in some browsers).

import type { FileType, KeyValueStore, OpenedFile, Platform, SaveRequest } from './platform.js';

/** A key-value store in a Map. Values are deep-copied in and out, as real storage would. */
export function memoryStore(): KeyValueStore {
  const data = new Map<string, unknown>();
  const copy = <T>(value: T): T => structuredClone(value);
  return {
    temporary: true,
    get<T>(key: string) {
      return Promise.resolve(data.has(key) ? copy(data.get(key) as T) : undefined);
    },
    set(key, value) {
      data.set(key, copy(value));
      return Promise.resolve();
    },
    delete(key) {
      data.delete(key);
      return Promise.resolve();
    },
    list<T>(prefix: string) {
      const out = [...data.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, value]) => ({ key, value: copy(value as T) }));
      return Promise.resolve(out);
    },
  };
}

/** A memory platform, with what it was asked to do kept for tests to read. */
export interface MemoryPlatform extends Platform {
  /** Files saved, in order. */
  saved: SaveRequest[];
  /** Text copied, in order. */
  copied: string[];
  /** The file `openFile` will return next. */
  nextFile: OpenedFile | null;
  /** The launch fragment `takeLaunchFragment` will return. */
  fragment: string;
}

/** Makes a text file as `openFile` would return it. */
export function textFile(name: string, text: string): OpenedFile {
  return {
    name,
    text: () => Promise.resolve(text),
    bytes: () => Promise.resolve(new TextEncoder().encode(text)),
  };
}

/** A Platform with nothing behind it. */
export function memoryPlatform(): MemoryPlatform {
  const platform: MemoryPlatform = {
    id: 'memory',
    storage: memoryStore(),
    saved: [],
    copied: [],
    nextFile: null,
    fragment: '',
    openFile(_types: readonly FileType[]) {
      const file = platform.nextFile;
      platform.nextFile = null;
      return Promise.resolve(file);
    },
    saveFile(request) {
      platform.saved.push(request);
      return Promise.resolve(request.name);
    },
    copyText(text) {
      platform.copied.push(text);
      return Promise.resolve(true);
    },
    appUrl: () => 'https://talcmap.example/app/',
    takeLaunchFragment() {
      const fragment = platform.fragment;
      platform.fragment = '';
      return fragment;
    },
  };
  return platform;
}
