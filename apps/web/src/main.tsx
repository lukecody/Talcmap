// The editor's entry point: platform, features, shell, then the first screen.

import { render } from 'preact';
import './styles/index.css';
import './styles/platform.css';
import { App } from './app/App.js';
import { commands } from './app/commands.js';
import { attachKeys } from './app/keys.js';
import { overlayStats, resetOverlayStats } from './app/overlay-view.js';
import { boot, flushAutosave, library } from './app/session.js';
import './features/index.js';
import { watchIncoming } from './features/incoming/index.js';
import { currentMap } from './map/MapView.js';
import { basemap, camera, hitAt, projection } from './map/view.js';
import { detectHost, inDesktopApp } from './platform/host.js';
import { setPlatform } from './platform/index.js';
import { board, edit } from './state/board.js';
import { phaseId, saveState, screen, selection, toolId } from './state/ui.js';

declare global {
  interface Window {
    /** Handles for automated tests and for poking around in the console. Not an API. */
    __talcmap?: unknown;
  }
}

async function start(): Promise<void> {
  const root = document.getElementById('kit');
  if (!root) throw new Error('The page has no #kit element.');
  // The browser or the desktop app: each brings its own files, clipboard and storage.
  const host = await detectHost();
  setPlatform(host.platform);
  // MapLibre draws its text with this font; make sure it is ready before the first map.
  try {
    await Promise.all([
      document.fonts.load('500 12px Geist'),
      document.fonts.load('600 12px Geist'),
      document.fonts.load('italic 500 12px Geist'),
    ]);
  } catch {
    // The map falls back to the system font.
  }
  render(<App />, root);
  attachKeys();
  if (!inDesktopApp()) {
    addEventListener('beforeunload', (event) => {
      if (
        host.platform.storage.temporary ||
        (screen.peek() === 'editor' && saveState.peek() !== 'saved')
      ) {
        void flushAutosave();
        event.preventDefault();
        event.returnValue = true;
      }
    });
  }
  addEventListener('pagehide', () => void flushAutosave());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushAutosave();
  });
  window.__talcmap = {
    map: currentMap,
    basemap: () => basemap.value,
    board: () => board.value,
    edit,
    projection: () => projection.value,
    camera,
    hitAt,
    library,
    commands,
    state: () => ({
      screen: screen.value,
      tool: toolId.value,
      phase: phaseId.value,
      selection: selection.value,
    }),
    overlayStats,
    resetOverlayStats,
    flush: flushAutosave,
  };
  await boot();
  // The launch queue can deliver a file immediately when its consumer is installed.
  // Let the library finish restoring the previous board first.
  watchIncoming();
  await host.started();
}

void start();
