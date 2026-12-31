// The Platform inside the desktop app (Tauri). Storage is the same IndexedDB the browser build
// uses; files, dialogs and the clipboard go to the shell (apps/desktop/src-tauri), which only
// ever touches files the user chose. This module is loaded only inside the desktop app.

import type {
  DiskFile,
  DiskFiles,
  DiskWriteResult,
  FileType,
  OpenedFile,
  Platform,
  RecentFile,
} from './platform.js';
import { stampOf } from './stamp.js';
import { fetchBytes, safeStore } from './web.js';

/** How the page talks to the shell. The real one is Tauri's; tests pass a fake. */
export interface Bridge {
  /** Calls a command of the shell. `args` is an object, or bytes sent as they are. */
  invoke<T>(
    command: string,
    args?: Record<string, unknown> | Uint8Array,
    options?: { headers: Record<string, string> },
  ): Promise<T>;
  /** Listens for an event from the shell. Resolves to a function that stops listening. */
  listen<T>(event: string, handler: (payload: T) => void): Promise<() => void>;
}

/** What the shell says about itself. */
export interface DesktopInfo {
  /** The app's version. */
  version: string;
  /** `macos`, `windows` or `linux`. */
  os: string;
  /** Processor type, for example `aarch64`. */
  arch: string;
  /** The app's identifier, `com.talcmap.app`. */
  identifier: string;
  /** `owner/name` of the project on GitHub. */
  repository: string;
  /** True when this build can check for updates. */
  updater: boolean;
  /** True when the app was started to test itself and exit. */
  selfTest: boolean;
  reduceTransparency: boolean;
}

/** A file as the shell names it. */
interface ShellFile {
  path: string;
  name: string;
}

type WriteOutcome = { result: 'written'; stamp: string } | { result: 'changed' };

/** Tauri's own bridge. */
export async function tauriBridge(): Promise<Bridge> {
  const [{ invoke }, { listen }] = await Promise.all([
    import('@tauri-apps/api/core'),
    import('@tauri-apps/api/event'),
  ]);
  return {
    invoke: (command, args, options) => invoke(command, args, options),
    listen: (event, handler) => listen(event, (e) => handler(e.payload as never)),
  };
}

const filters = (types: readonly FileType[]): { name: string; extensions: string[] }[] =>
  types.map((t) => ({
    name: t.description,
    extensions: t.extensions.map((e) => e.replace(/^\./, '')),
  }));

async function toBytes(data: string | Blob): Promise<Uint8Array> {
  return typeof data === 'string'
    ? new TextEncoder().encode(data)
    : new Uint8Array(await data.arrayBuffer());
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** A file on disk as the app reads files. The contents are read once, when first asked for. */
export function diskFile(bridge: Bridge, file: ShellFile): OpenedFile & { path: string } {
  let loading: Promise<Uint8Array> | null = null;
  const bytes = (): Promise<Uint8Array> => {
    loading ??= bridge
      .invoke<ArrayBuffer | number[]>('files_read', { path: file.path })
      .then((raw) => new Uint8Array(raw));
    return loading;
  };
  return {
    name: file.name,
    path: file.path,
    bytes,
    text: async () => new TextDecoder().decode(await bytes()),
  };
}

/** Real files through the shell. */
export function diskFiles(bridge: Bridge): DiskFiles {
  const write = async (
    path: string,
    data: string | Blob,
    options: { expect?: string } = {},
  ): Promise<DiskWriteResult> => {
    // The path travels in a header (the body is the file), so it is percent-encoded.
    const headers: Record<string, string> = { 'x-talcmap-path': encodeURIComponent(path) };
    if (options.expect) headers['x-talcmap-expect'] = options.expect;
    try {
      const outcome = await bridge.invoke<WriteOutcome>('files_write', await toBytes(data), {
        headers,
      });
      return outcome.result === 'written'
        ? { ok: true, stamp: outcome.stamp }
        : { ok: false, reason: 'changed', message: 'The file has changed on disk.' };
    } catch (error) {
      return { ok: false, reason: 'failed', message: message(error) };
    }
  };
  return {
    async read(path) {
      const name = path.split(/[\\/]/).pop() ?? path;
      const file = diskFile(bridge, { path, name });
      const stamp = stampOf(await file.bytes());
      return { ...file, stamp };
    },
    write,
    async saveAs(request): Promise<DiskFile | null> {
      const type = { ...request.type, extensions: request.type.extensions.slice(0, 1) };
      const picked = await bridge.invoke<ShellFile | null>('files_pick_save', {
        name: request.name,
        filters: filters([type]),
      });
      if (!picked) return null;
      const result = await write(picked.path, request.data);
      if (!result.ok) throw new Error(result.message);
      return { ...picked, stamp: result.stamp };
    },
    recent: () => bridge.invoke<RecentFile[]>('files_recent'),
    clearRecent: () => bridge.invoke<undefined>('files_clear_recent'),
    reveal: (path) => bridge.invoke<undefined>('files_reveal', { path }),
  };
}

/**
 * The Platform for the desktop app. `webUrl` is the address of the public web app: share links
 * are built on it, because nobody else can open a link into this app's own window.
 */
export function tauriPlatform(bridge: Bridge, webUrl: string): Platform {
  const files = diskFiles(bridge);
  return {
    id: 'tauri',
    storage: safeStore(),
    async openFile(types) {
      const picked = await bridge.invoke<ShellFile | null>('files_pick_open', {
        filters: filters(types),
      });
      return picked ? diskFile(bridge, picked) : null;
    },
    async saveFile(request) {
      const saved = await files.saveAs(request);
      return saved ? saved.name : null;
    },
    async copyText(text) {
      try {
        await bridge.invoke('copy_text', { text });
        return true;
      } catch {
        return false;
      }
    },
    appUrl: () => webUrl,
    // Nothing launches the desktop app with a link: files arrive through the shell instead.
    takeLaunchFragment: () => '',
    // The same `fetch` as the browser build for now, so the window's content security policy
    // applies (HTTPS hosts only). A native download, where `userAgent` is obeyed, fits here.
    fetchBytes,
    files,
  };
}
