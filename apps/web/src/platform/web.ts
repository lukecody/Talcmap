// The Platform in a browser: IndexedDB for storage, the File System Access API for files where
// the browser has it (with a plain download or <input type="file"> otherwise), and the async
// clipboard.

import { memoryStore } from './memory.js';
import type {
  FetchBytesOptions,
  FileType,
  KeyValueStore,
  OpenedFile,
  Platform,
  SaveRequest,
} from './platform.js';

const DB_NAME = 'talcmap';
const STORE = 'kv';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/**
 * A key-value store in IndexedDB: one database with one object store, keyed by string. Pass a
 * factory to use another IndexedDB (tests pass fake-indexeddb's).
 */
export function indexedDbStore(factory: IDBFactory = indexedDB, name = DB_NAME): KeyValueStore {
  let opening: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(name, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open storage'));
      req.onblocked = () => reject(new Error('Storage is blocked by another tab'));
    });
    return opening;
  };
  const store = async (mode: IDBTransactionMode): Promise<IDBObjectStore> =>
    (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    async get<T>(key: string) {
      return (await request((await store('readonly')).get(key))) as T | undefined;
    },
    async set(key, value) {
      const s = await store('readwrite');
      const committed = new Promise<void>((resolve, reject) => {
        s.transaction.oncomplete = () => resolve();
        s.transaction.onabort = () =>
          reject(s.transaction.error ?? new Error('Storage write aborted'));
      });
      const written = request(s.put(value, key));
      // No more requests in this transaction. Start committing now so an immediate
      // page reload can't abort a settings change while waiting for the success event.
      s.transaction.commit?.();
      await Promise.all([written, committed]);
    },
    async delete(key) {
      await request((await store('readwrite')).delete(key));
    },
    async list<T>(prefix: string) {
      const s = await store('readonly');
      const range = IDBKeyRange.bound(prefix, prefix + '￿');
      const [keys, values] = await Promise.all([
        request(s.getAllKeys(range)),
        request(s.getAll(range) as IDBRequest<T[]>),
      ]);
      return keys.map((key, i) => ({
        key: typeof key === 'string' ? key : '',
        value: values[i] as T,
      }));
    },
  };
}

/** IndexedDB when the browser allows it, memory otherwise (nothing then survives a reload). */
export function safeStore(makeStore: () => KeyValueStore = indexedDbStore): KeyValueStore {
  // Choose once before the first write. A later quota error must reach autosave, otherwise
  // existing boards disappear from the library and unsaved edits can look permanent.
  let temporary = false;
  const ready = (async () => {
    try {
      const store = makeStore();
      await store.get('storage-probe');
      return store;
    } catch {
      temporary = true;
      return memoryStore();
    }
  })();
  return {
    get temporary() {
      return temporary;
    },
    get: async <T>(key: string) => (await ready).get<T>(key),
    set: async (key, value) => (await ready).set(key, value),
    delete: async (key) => (await ready).delete(key),
    list: async <T>(prefix: string) => (await ready).list<T>(prefix),
  };
}

// The File System Access API, as far as this file uses it. Not yet in TypeScript's DOM library.
interface PickerType {
  description: string;
  accept: Record<string, string[]>;
}
interface FilePickers {
  showOpenFilePicker?: (options: {
    types: PickerType[];
    multiple: false;
  }) => Promise<{ getFile(): Promise<File> }[]>;
  showSaveFilePicker?: (options: { suggestedName: string; types: PickerType[] }) => Promise<{
    name: string;
    createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
  }>;
}

const pickerTypes = (types: readonly FileType[]): PickerType[] =>
  types.map((t) => ({ description: t.description, accept: { [t.mime]: t.extensions } }));

const isAbort = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

/** A browser `File` as the app reads files. */
export function fromFile(file: File): OpenedFile {
  return {
    name: file.name,
    text: () => file.text(),
    bytes: async () => new Uint8Array(await file.arrayBuffer()),
    blob: () => Promise.resolve(file),
  };
}

function pickWithInput(types: readonly FileType[]): Promise<OpenedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = types.flatMap((t) => [...t.extensions, t.mime]).join(',');
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.remove();
      resolve(file ? fromFile(file) : null);
    });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve(null);
    });
    document.body.append(input);
    input.click();
  });
}

function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Downloads a URL with `fetch`. `userAgent` cannot be honoured here: browsers do not let a page
 * choose it.
 */
export async function fetchBytes(
  url: string,
  options: FetchBytesOptions = {},
): Promise<Uint8Array> {
  const response = await fetch(url, options.signal ? { signal: options.signal } : {});
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** The Platform for a browser tab. */
export function webPlatform(): Platform {
  const pickers = window as unknown as FilePickers;
  let fragment = location.hash.replace(/^#/, '');
  return {
    id: 'web',
    storage: safeStore(),
    async openFile(types) {
      if (pickers.showOpenFilePicker) {
        try {
          const [handle] = await pickers.showOpenFilePicker({
            types: pickerTypes(types),
            multiple: false,
          });
          return handle ? fromFile(await handle.getFile()) : null;
        } catch (error) {
          if (isAbort(error)) return null;
          // Blocked (in a frame, say): fall through to the plain file input.
        }
      }
      return pickWithInput(types);
    },
    async saveFile(req: SaveRequest) {
      const blob =
        typeof req.data === 'string' ? new Blob([req.data], { type: req.type.mime }) : req.data;
      if (pickers.showSaveFilePicker) {
        try {
          const handle = await pickers.showSaveFilePicker({
            suggestedName: req.name,
            types: pickerTypes([{ ...req.type, extensions: req.type.extensions.slice(0, 1) }]),
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          return handle.name;
        } catch (error) {
          if (isAbort(error)) return null;
          // Blocked or unsupported for this type: fall through to a download.
        }
      }
      download(req.name, blob);
      return req.name;
    },
    async copyText(text) {
      try {
        if (!navigator.clipboard || !window.isSecureContext) return false;
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    },
    appUrl: () => location.href.split('#')[0] ?? location.href,
    takeLaunchFragment() {
      const taken = fragment;
      fragment = '';
      if (taken && location.hash) {
        try {
          history.replaceState(null, '', location.pathname + location.search);
        } catch {
          // Not allowed here (a sandboxed frame); the link simply stays in the address bar.
        }
      }
      return taken;
    },
    fetchBytes,
  };
}
