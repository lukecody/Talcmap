// Installing the web app, and asking the browser to keep its storage. Signals the UI reads;
// features/install turns them into a command, a dialog and the About panel.

import { signal } from '@preact/signals';

// Chromium's install prompt event. Not in TypeScript's DOM library.
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** How this browser installs the app. */
export type InstallRoute =
  | 'prompt' // the browser has an install prompt and it is ready
  | 'ios' // iPhone or iPad: Share, then Add to Home Screen
  | 'mac-safari' // Safari on a Mac: File, then Add to Dock
  | null; // already installed, or this browser cannot install

const prompt = signal<BeforeInstallPromptEvent | null>(null);

/** True when the app is running installed (its own window, no browser bars). */
export const installed = signal(false);

function standalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    ['standalone', 'window-controls-overlay', 'minimal-ui'].some(
      (mode) => typeof matchMedia === 'function' && matchMedia(`(display-mode: ${mode})`).matches,
    )
  );
}

/** Which Apple browser family a user agent is, if any. Exported for tests. */
export function appleKind(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
): 'ios' | 'mac-safari' | null {
  // iPadOS says it is a Mac; a Mac with a touch screen does not exist.
  if (/iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1))
    return 'ios';
  const safari = /Safari\//.test(userAgent) && !/Chrome|Chromium|Edg\/|OPR\//.test(userAgent);
  return /Macintosh/.test(userAgent) && safari ? 'mac-safari' : null;
}

/** How the app can be installed here and now. Reads signals, so it can drive a `when`. */
export function installRoute(): InstallRoute {
  if (installed.value || typeof navigator === 'undefined' || typeof location === 'undefined')
    return null;
  if (prompt.value) return 'prompt';
  // Only a page in a browser can be installed: not the desktop app, not a file.
  if (!/^https?:$/.test(location.protocol) || '__TAURI_INTERNALS__' in globalThis) return null;
  return appleKind(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
}

/** Shows the browser's install prompt. Resolves to true when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = prompt.value;
  if (!event) return false;
  prompt.value = null;
  await event.prompt();
  return (await event.userChoice).outcome === 'accepted';
}

/** Starts listening for the browser's install events. Call once at start-up. */
export function watchInstall(): void {
  installed.value = standalone();
  addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's own banner away; the app offers Install in its menu instead.
    event.preventDefault();
    prompt.value = event as BeforeInstallPromptEvent;
  });
  addEventListener('appinstalled', () => {
    prompt.value = null;
    installed.value = true;
    void keepStorage();
  });
}

/** What the browser says about the app's storage. */
export interface StorageFacts {
  /** Bytes used by this app on this device, when the browser will say. */
  used?: number;
  /** Bytes the browser would let it use. */
  quota?: number;
  /** True when the browser has promised not to clear it to make room. Undefined: cannot tell. */
  persistent?: boolean;
}

/** Reads storage use and whether it is protected. Never throws. */
export async function storageFacts(): Promise<StorageFacts> {
  const facts: StorageFacts = {};
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (estimate?.usage !== undefined) facts.used = estimate.usage;
    if (estimate?.quota !== undefined) facts.quota = estimate.quota;
    const persistent = await navigator.storage?.persisted?.();
    if (persistent !== undefined) facts.persistent = persistent;
  } catch {
    // A browser that refuses to say: leave the facts empty.
  }
  return facts;
}

let asked = false;

/**
 * Asks the browser to protect the app's storage from being cleared when the device runs short.
 * Asks at most once per run unless `again` is set. Resolves to whether it is protected now.
 */
export async function keepStorage(again = false): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    if (asked && !again) return false;
    asked = true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** A byte count as people read it: `820 KB`, `3.4 MB`, `1.2 GB`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
