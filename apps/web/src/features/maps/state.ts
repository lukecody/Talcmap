// What the maps feature shows on screen, as signals: whether the device is online, and whether
// the download frame and the coverage outlines are showing.

import { signal } from '@preact/signals';

/** False when the browser says there is no network at all. */
export const online = signal(typeof navigator === 'undefined' ? true : navigator.onLine !== false);

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => (online.value = true));
  window.addEventListener('offline', () => (online.value = false));
}

/** True while the user is framing an area to download. */
export const framing = signal(false);

/** True while the outlines of installed packs are drawn on the map. */
export const coverage = signal(false);
