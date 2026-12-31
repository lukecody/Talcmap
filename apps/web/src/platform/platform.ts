// The Platform: everything the app asks of the machine it runs on. Files, the clipboard and
// storage all go through this interface, so the same app runs in a browser (web.ts) and in the
// desktop app (tauri.ts). Keep it small and async. docs/features/platforms.md describes both.

/** A kind of file, for open and save dialogs. */
export interface FileType {
  /** What the dialog calls it, for example `Talcmap board`. */
  description: string;
  /** MIME type, for example `application/json`. */
  mime: string;
  /** Extensions with their dot, for example `['.talc']`. The first is used when saving. */
  extensions: string[];
}

/** A file the user picked. */
export interface OpenedFile {
  /** File name with its extension. */
  name: string;
  /** The contents as text. */
  text(): Promise<string>;
  /** The contents as bytes. */
  bytes(): Promise<Uint8Array>;
  /**
   * The contents as a Blob that is read only where it is sliced, for files too big to load
   * whole (a map pack). Optional: callers fall back to `bytes()`.
   */
  blob?(): Promise<Blob>;
  /** Where the file is on disk, when the platform knows (the desktop app). */
  path?: string;
}

/** What to save. */
export interface SaveRequest {
  /** Suggested file name with its extension. */
  name: string;
  /** What kind of file it is. */
  type: FileType;
  /** The contents. */
  data: string | Blob;
}

/**
 * Persistent storage on the device: a flat key-value store. Keys are strings with `/` separating
 * a namespace from a name (`boards/b4k2n8x0qz`); values are anything that survives a structured
 * clone (plain objects, arrays, strings, numbers, Blobs).
 */
export interface KeyValueStore {
  /** True if the library lasts only for the current session. */
  readonly temporary?: boolean;
  /** The value under a key, or undefined. */
  get<T>(key: string): Promise<T | undefined>;
  /** Stores a value, replacing any that was there. */
  set(key: string, value: unknown): Promise<void>;
  /** Removes a key. Does nothing when it is not there. */
  delete(key: string): Promise<void>;
  /** Every entry whose key starts with `prefix`, in key order. */
  list<T>(prefix: string): Promise<{ key: string; value: T }[]>;
}

/**
 * Large files kept on the device in folders: offline map packs. One folder per pack, a few files
 * in each. The web app keeps them in the browser's private file system; a desktop shell can
 * supply a store over a real folder, and the same files work in both.
 */
export interface FileStore {
  /** Which implementation this is: `opfs`, `memory`, later `folder`. */
  readonly id: string;
  /** True when files survive closing the app. */
  readonly persistent: boolean;
  /** Names of every folder. */
  folders(): Promise<string[]>;
  /** A file, or null when it is not there. Reading is lazy: slices load only when asked for. */
  read(folder: string, name: string): Promise<Blob | null>;
  /**
   * Writes a file, replacing any that was there. The new contents may be built from slices of
   * the file being replaced: implementations write beside it first and swap at the end.
   */
  write(folder: string, name: string, data: Blob): Promise<void>;
  /** Removes one file, or the whole folder when `name` is left out. */
  remove(folder: string, name?: string): Promise<void>;
}

/** A map tile as a server answered. */
export interface FetchedTile {
  /** HTTP status. */
  status: number;
  /** The body, decompressed. Empty when there was none. */
  bytes: Uint8Array;
  /** Bytes that crossed the network, when known (the `Content-Length` header). */
  transferred?: number;
  /** Seconds the server asked us to wait before trying again (`Retry-After`). */
  retryAfter?: number;
}

/** Options for {@link Platform.fetchBytes}. */
export interface FetchBytesOptions {
  /**
   * The User-Agent to send, for servers that ask automated clients to name themselves (some map
   * tile servers do). Browsers do not let a page set it, so only a native implementation obeys.
   */
  userAgent?: string;
  /** Stops the download. */
  signal?: AbortSignal;
}

/** A file on disk the user opened or saved before. */
export interface RecentFile {
  /** Full path. */
  path: string;
  /** File name with its extension. */
  name: string;
}

/** What {@link DiskFiles.read} and {@link DiskFiles.saveAs} tell you about a file. */
export interface DiskFile {
  /** Full path. */
  path: string;
  /** File name with its extension. */
  name: string;
  /** A fingerprint of the contents, to notice later that the file changed on disk. */
  stamp: string;
}

/** The result of {@link DiskFiles.write}. */
export type DiskWriteResult =
  { ok: true; stamp: string } | { ok: false; reason: 'changed' | 'failed'; message: string };

/**
 * Real files, by path. Only the desktop app has this. A path is only ever one the user chose (in
 * a dialog, by opening the file, from the recent list): the app cannot name a path of its own.
 */
export interface DiskFiles {
  /** Reads a file the user chose earlier. Rejects when it has gone or was never chosen. */
  read(path: string): Promise<OpenedFile & DiskFile>;
  /**
   * Writes a file the user chose earlier. With `expect`, the write is refused (`changed`) when
   * the file on disk no longer has that stamp, so someone else's changes are not overwritten
   * without asking.
   */
  write(path: string, data: string | Blob, options?: { expect?: string }): Promise<DiskWriteResult>;
  /** Asks where to save, and saves there. Resolves to null when the user cancels. */
  saveAs(request: SaveRequest): Promise<DiskFile | null>;
  /** Files opened or saved lately, newest first. */
  recent(): Promise<RecentFile[]>;
  /** Empties the recent list. */
  clearRecent(): Promise<void>;
  /** Shows a file in Finder or Explorer. */
  reveal(path: string): Promise<void>;
}

/** What the app needs from the machine it runs on. */
export interface Platform {
  /** Which implementation this is: `web`, `tauri` or `memory`. */
  readonly id: string;
  /** Storage that survives closing the app. */
  readonly storage: KeyValueStore;
  /** Asks the user to pick a file to open. Resolves to null when they cancel. */
  openFile(types: readonly FileType[]): Promise<OpenedFile | null>;
  /** Saves a file where the user chooses. Resolves to the saved name, or null when they cancel. */
  saveFile(request: SaveRequest): Promise<string | null>;
  /** Puts text on the clipboard. Resolves to false when the platform would not allow it. */
  copyText(text: string): Promise<boolean>;
  /** The address share links are built on (no fragment). */
  appUrl(): string;
  /**
   * The fragment the app was launched with (after the `#`), for opening share links. It is
   * consumed: the second call returns an empty string.
   */
  takeLaunchFragment(): string;
  /**
   * Where offline map packs are kept. Optional: without it the maps feature uses the browser's
   * private file system (OPFS).
   */
  readonly mapFiles?: FileStore;
  /**
   * Fetches one map tile. Optional: without it the maps feature uses `fetch`. A desktop shell
   * supplies native code here so requests carry the app's own User-Agent, which a browser cannot
   * set and tile providers ask for.
   */
  fetchTile?(url: string, signal?: AbortSignal): Promise<FetchedTile>;
  /**
   * Downloads a URL and resolves to its bytes; rejects on a network error or a status outside
   * 200 to 299. Optional: callers must fall back to `fetch` when it is absent. It is the seam for
   * map downloads: today both implementations use `fetch`, so the request is subject to the
   * page's rules (CORS, the desktop app's content security policy); the desktop app can later
   * make the request natively, where `userAgent` is obeyed and those rules do not apply.
   */
  fetchBytes?(url: string, options?: FetchBytesOptions): Promise<Uint8Array>;
  /** Real files by path. Present in the desktop app only. */
  readonly files?: DiskFiles;
}

/** The board file type. */
export const TALC_FILE: FileType = {
  description: 'Talcmap board',
  mime: 'application/json',
  extensions: ['.talc', '.json'],
};
