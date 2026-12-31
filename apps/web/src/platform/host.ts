// Picks the Platform for where the app is running: the desktop app (Tauri) or a browser. The
// desktop code is a separate chunk, loaded only inside the desktop app.

import type { Platform } from './platform.js';
import { registerServiceWorker } from './service-worker.js';
import { webPlatform } from './web.js';

/** What start-up needs from the host. */
export interface Host {
  /** The platform to install. */
  platform: Platform;
  /** Call once the first screen is up: the host then does its own setting up. */
  started(): Promise<void>;
}

/** True inside the desktop app's window. */
export function inDesktopApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Works out where the app is running and returns its platform. */
export async function detectHost(): Promise<Host> {
  if (inDesktopApp()) {
    const { tauriBridge, tauriPlatform } = await import('./tauri.js');
    const bridge = await tauriBridge();
    return {
      platform: tauriPlatform(bridge, __APP_WEB_URL__),
      async started() {
        // The desktop app's own features (real files, the menu bar, the window's title).
        const { startDesktop } = await import('../features/desktop/index.js');
        await startDesktop(bridge);
      },
    };
  }
  return {
    platform: webPlatform(),
    async started() {
      // The dev server has no worker to register; the production build does.
      if (import.meta.env.PROD) await registerServiceWorker();
    },
  };
}
