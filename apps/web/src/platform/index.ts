// The Platform the app is running on. main.tsx installs the real one; tests install a memory one.

import type { Platform } from './platform.js';

export type {
  FetchedTile,
  FileStore,
  DiskFile,
  DiskFiles,
  DiskWriteResult,
  FetchBytesOptions,
  FileType,
  KeyValueStore,
  OpenedFile,
  Platform,
  RecentFile,
  SaveRequest,
} from './platform.js';
export { TALC_FILE } from './platform.js';

let current: Platform | null = null;

/** Installs the platform. Call once, before anything uses files, storage or the clipboard. */
export function setPlatform(platform: Platform): void {
  current = platform;
}

/** The installed platform. */
export function platform(): Platform {
  if (!current) throw new Error('No platform installed: call setPlatform first.');
  return current;
}
