// The page's side of the service worker (src/sw/sw.ts): registering it, noticing a new version,
// and switching to it when the user says so. Nothing here ever reloads the page by itself.

import { signal } from '@preact/signals';

/** True once the app shell is stored on this device, so the app starts with no network. */
export const offlineReady = signal(false);

/** True when a newer version is waiting. {@link applyUpdate} switches to it. */
export const updateReady = signal(false);

/** How often an open app asks whether there is a newer version, in milliseconds. */
export const UPDATE_CHECK_MS = 60 * 60 * 1000;

let registration: ServiceWorkerRegistration | null = null;
let reloading = false;

/** True where a service worker can run: a secure http(s) page in a browser that has them. */
export function serviceWorkerSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    /^https?:$/.test(location.protocol) &&
    window.isSecureContext
  );
}

function watch(worker: ServiceWorker | null): void {
  if (!worker) return;
  const check = (): void => {
    // "installed" with a worker already in charge means this one is an update, waiting its turn.
    if (worker.state === 'installed' && navigator.serviceWorker.controller)
      updateReady.value = true;
    if (worker.state === 'activated') offlineReady.value = true;
  };
  worker.addEventListener('statechange', check);
  check();
}

/**
 * Registers the worker beside the page (`./sw.js`, so any base path works). Safe to call
 * anywhere: it does nothing where service workers cannot run. Resolves when registered.
 */
export async function registerServiceWorker(url = './sw.js'): Promise<void> {
  if (!serviceWorkerSupported() || registration) return;
  const sw = navigator.serviceWorker;
  let controlled = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (reloading) return location.reload();
    // The first worker taking charge is not an update. A later change is: another window
    // switched versions, so this one should reload when the user is ready.
    if (controlled) updateReady.value = true;
    controlled = true;
    offlineReady.value = true;
  });
  try {
    const reg = await sw.register(url, { scope: './', updateViaCache: 'none' });
    registration = reg;
    if (reg.active) offlineReady.value = true;
    if (reg.waiting && sw.controller) updateReady.value = true;
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
  } catch (error) {
    console.warn('Talcmap could not set up offline use.', error);
    return;
  }
  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - checked < UPDATE_CHECK_MS) return;
    checked = Date.now();
    void checkForUpdate();
  });
}

/** Asks the server whether there is a newer version. Quietly does nothing when offline. */
export async function checkForUpdate(): Promise<void> {
  try {
    await registration?.update();
  } catch {
    // Offline, or the server is away: try again another time.
  }
}

/**
 * Switches to the waiting version and reloads the page. Call only when the user asked: save
 * anything pending first.
 */
export function applyUpdate(): void {
  const waiting = registration?.waiting;
  if (!waiting) return location.reload();
  reloading = true;
  waiting.postMessage({ type: 'skip-waiting' });
  // The reload happens on `controllerchange`; this is the fallback if that never comes.
  setTimeout(() => location.reload(), 4000);
}
