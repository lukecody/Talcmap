// Where packs are kept. Everything goes through the platform's FileStore interface: the
// browser's private file system (OPFS) on the web, memory in tests and where a browser refuses
// storage, a real folder in the desktop build later.

import { platform } from '../../../platform/index.js';
import type { FileStore } from '../../../platform/index.js';

/** A FileStore in memory. Nothing survives a reload. */
export function memoryFileStore(): FileStore {
  const files = new Map<string, Blob>();
  const key = (folder: string, name: string): string => `${folder}/${name}`;
  return {
    id: 'memory',
    persistent: false,
    folders() {
      return Promise.resolve([...new Set([...files.keys()].map((k) => k.split('/')[0]!))].sort());
    },
    read: (folder, name) => Promise.resolve(files.get(key(folder, name)) ?? null),
    async write(folder, name, data) {
      // Copy the bytes: the new contents may be slices of the Blob being replaced.
      files.set(key(folder, name), new Blob([await data.arrayBuffer()], { type: data.type }));
    },
    remove(folder, name) {
      if (name !== undefined) files.delete(key(folder, name));
      else for (const k of [...files.keys()]) if (k.startsWith(`${folder}/`)) files.delete(k);
      return Promise.resolve();
    },
  };
}

/** Top-level folder inside the browser's private file system. */
const OPFS_ROOT = 'maps';

interface WriteReply {
  id: number;
  error?: string;
}

/**
 * A FileStore in the browser's origin private file system. Reads use `getFile()`, which every
 * browser with OPFS has. Writes go through a worker using a synchronous access handle: the one
 * way of writing that works back to Safari 15.2 (`createWritable` only arrived in Safari 26).
 */
export function opfsFileStore(): FileStore {
  let worker: Worker | null = null;
  let nextId = 1;
  const waiting = new Map<number, { resolve(): void; reject(error: Error): void }>();
  const post = (message: Record<string, unknown>): Promise<void> => {
    if (!worker) {
      worker = new Worker(new URL('./opfs-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<WriteReply>) => {
        const job = waiting.get(event.data.id);
        waiting.delete(event.data.id);
        if (event.data.error) job?.reject(new Error(event.data.error));
        else job?.resolve();
      };
      worker.onerror = () => {
        for (const job of waiting.values()) job.reject(new Error('Could not write the map file.'));
        waiting.clear();
        worker = null;
      };
    }
    const id = nextId++;
    return new Promise<void>((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      worker!.postMessage({ ...message, id, root: OPFS_ROOT });
    });
  };
  const root = async (create: boolean): Promise<FileSystemDirectoryHandle | null> => {
    try {
      return await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle(OPFS_ROOT, { create });
    } catch {
      return null;
    }
  };
  return {
    id: 'opfs',
    persistent: true,
    async folders() {
      const dir = await root(false);
      if (!dir) return [];
      const names: string[] = [];
      const entries = (
        dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }
      ).entries();
      for await (const [name, handle] of entries) if (handle.kind === 'directory') names.push(name);
      return names.sort();
    },
    async read(folder, name) {
      try {
        const dir = await (await root(false))?.getDirectoryHandle(folder);
        return dir ? await (await dir.getFileHandle(name)).getFile() : null;
      } catch {
        return null;
      }
    },
    write: (folder, name, data) => post({ op: 'write', folder, name, data }),
    async remove(folder, name) {
      const dir = await root(false);
      if (!dir) return;
      try {
        if (name === undefined) await dir.removeEntry(folder, { recursive: true });
        else await (await dir.getDirectoryHandle(folder)).removeEntry(name);
      } catch {
        // Already gone.
      }
    },
  };
}

/** True when this browser has the origin private file system and workers. */
export function hasOpfs(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function' &&
    typeof Worker === 'function'
  );
}

let store: FileStore | null = null;

/** The store packs live in: the platform's, else OPFS, else memory. */
export function packStore(): FileStore {
  store ??= platform().mapFiles ?? (hasOpfs() ? opfsFileStore() : memoryFileStore());
  return store;
}

/** Replaces the store (tests). */
export function setPackStore(next: FileStore | null): void {
  store = next;
}

/** How much room the device gives the app. */
export interface StorageInfo {
  /** Bytes the app is using, or null when the browser will not say. */
  used: number | null;
  /** Bytes the app may use in all, or null when the browser will not say. */
  quota: number | null;
  /** True when the browser has promised not to clear the app's storage on its own. */
  persisted: boolean | null;
}

/** Asks the browser how much storage is used and allowed, and whether it is protected. */
export async function storageInfo(): Promise<StorageInfo> {
  const info: StorageInfo = { used: null, quota: null, persisted: null };
  if (typeof navigator === 'undefined' || !navigator.storage) return info;
  try {
    const estimate = await navigator.storage.estimate();
    info.used = estimate.usage ?? null;
    info.quota = estimate.quota ?? null;
  } catch {
    // Left as unknown.
  }
  try {
    info.persisted = (await navigator.storage.persisted?.()) ?? null;
  } catch {
    // Left as unknown.
  }
  return info;
}

/**
 * Asks the browser to keep the app's storage (so it is not cleared when space runs short).
 * Browsers decide by themselves; the answer is what they decided.
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}
