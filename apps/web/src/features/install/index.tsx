// The app as a product: installing it, updating it, and the About panel with the facts about
// storage on this device. The work is in platform/ (install.ts, service-worker.ts); this is the
// command, the dialogs and the toast.

import { effect } from '@preact/signals';
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { registerCommand } from '../../app/commands.js';
import { flushAutosave } from '../../app/session.js';
import { registerDialog, registerMenuEntry, showDialog } from '../../app/slots.js';
import { inDesktopApp } from '../../platform/host.js';
import type { StorageFacts } from '../../platform/install.js';
import {
  formatBytes,
  installRoute,
  installed,
  keepStorage,
  promptInstall,
  storageFacts,
  watchInstall,
} from '../../platform/install.js';
import { applyUpdate, offlineReady, updateReady } from '../../platform/service-worker.js';
import { followViewport } from '../../platform/viewport.js';
import { saveState } from '../../state/ui.js';
import { APP_NAME, APP_TAGLINE, LOGO } from '../../ui/brand.js';
import { DialogHeader, toast } from '../../ui/index.js';

/** The product version, set at build time from the root package.json. */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

// ---------- install ----------

function InstallSteps({ close, mac }: { close: () => void; mac: boolean }): JSX.Element {
  return (
    <>
      <DialogHeader title={`Install ${APP_NAME}`} close={close} />
      <div class="k-db">
        <ol class="t-steps">
          {mac ? (
            <>
              <li>
                In Safari’s menu bar, open <b>File</b>.
              </li>
              <li>
                Choose <b>Add to Dock</b>.
              </li>
            </>
          ) : (
            <>
              <li>
                Tap <b>Share</b>{' '}
                <svg class="t-share" viewBox="0 0 18 18" aria-hidden="true">
                  <path d="M9 11.5V2.5M5.8 5.2 9 2l3.2 3.2M5 8H3.8v7.5h10.4V8H13" />
                </svg>
                .
              </li>
              <li>
                Choose <b>Add to Home Screen</b>.
              </li>
            </>
          )}
        </ol>
        <p class="k-note">It then opens like any app, and works with no signal.</p>
      </div>
    </>
  );
}

registerDialog({
  id: 'install-steps',
  title: `Install ${APP_NAME}`,
  render: (props, close) => <InstallSteps close={close} mac={props === 'mac-safari'} />,
});

async function install(): Promise<void> {
  const route = installRoute();
  if (route === 'prompt') {
    if (await promptInstall()) toast(`${APP_NAME} is installed`);
  } else if (route) showDialog('install-steps', route);
}

registerCommand({
  id: 'app.install',
  title: `Install ${APP_NAME}`,
  group: 'App',
  icon: 'down',
  when: () => installRoute() !== null,
  run: install,
});

// ---------- updates ----------

/** Saves anything pending, then switches to the new version. Only ever run by the user. */
export async function reloadToUpdate(): Promise<void> {
  await flushAutosave();
  applyUpdate();
}

registerCommand({
  id: 'app.update',
  title: 'Reload to update',
  group: 'App',
  icon: 'redo',
  when: () => updateReady.value,
  run: reloadToUpdate,
});

// ---------- about ----------

/** Extra rows for the About panel, added by the host (the desktop app adds its own). */
const aboutRows: { id: string; Row: () => ComponentChildren }[] = [];

/** Adds a row to the About panel, or replaces the one with the same id. */
export function registerAboutRow(id: string, Row: () => ComponentChildren): void {
  const at = aboutRows.findIndex((row) => row.id === id);
  if (at >= 0) aboutRows[at] = { id, Row };
  else aboutRows.push({ id, Row });
}

function StorageRows(): JSX.Element {
  const [facts, setFacts] = useState<StorageFacts>({});
  useEffect(() => {
    void storageFacts().then(setFacts);
  }, []);
  return (
    <>
      {facts.used !== undefined && (
        <div class="t-fact">
          <span>Space used</span>
          <b>{formatBytes(facts.used)}</b>
        </div>
      )}
      {facts.persistent !== undefined && (
        <div class="t-fact">
          <span>Kept if the device runs short of space</span>
          <b>{facts.persistent ? 'Yes' : 'No'}</b>
          {!facts.persistent && (
            <button
              type="button"
              class="k-btn"
              onClick={() => {
                void keepStorage(true)
                  .then(storageFacts)
                  .then((next) => {
                    setFacts(next);
                    if (!next.persistent)
                      toast('The browser decides this; installing the app helps');
                  });
              }}
            >
              Ask to keep
            </button>
          )}
        </div>
      )}
    </>
  );
}

function AboutDialog({ close }: { close: () => void }): JSX.Element {
  const desktop = inDesktopApp();
  const route = installRoute();
  return (
    <>
      <DialogHeader title={`About ${APP_NAME}`} close={close} />
      <div class="k-db t-about">
        <div class="t-abouthead">
          <span class="k-logo" dangerouslySetInnerHTML={{ __html: LOGO }} />
          <div>
            <b>{APP_NAME}</b>
            <small>{APP_TAGLINE}</small>
          </div>
        </div>
        <div class="t-facts">
          <div class="t-fact">
            <span>Version</span>
            <b data-fact="version">{APP_VERSION}</b>
          </div>
          <div class="t-fact">
            <span>Licence</span>
            <b>MIT, open source</b>
          </div>
        </div>
        <div class="t-facts" aria-label="Storage">
          <div class="t-fact">
            <span>Boards</span>
            <b>{desktop ? 'On this computer' : 'On this device, in this browser'}</b>
          </div>
          <StorageRows />
          {!desktop && (
            <div class="t-fact">
              <span>Works offline</span>
              <b data-fact="offline">{offlineReady.value ? 'Yes' : 'Not yet'}</b>
            </div>
          )}
          {!desktop && (
            <div class="t-fact">
              <span>Installed</span>
              <b>{installed.value ? 'Yes' : 'No'}</b>
              {route && (
                <button
                  type="button"
                  class="k-btn"
                  onClick={() => {
                    close();
                    void install();
                  }}
                >
                  Install
                </button>
              )}
            </div>
          )}
          {aboutRows.map(({ id, Row }) => (
            <Row key={id} />
          ))}
        </div>
      </div>
    </>
  );
}

registerDialog({
  id: 'about',
  title: `About ${APP_NAME}`,
  render: (_props, close) => <AboutDialog close={close} />,
});

registerCommand({
  id: 'app.about',
  title: `About ${APP_NAME}`,
  group: 'App',
  icon: 'offline',
  run: () => void showDialog('about'),
});

registerMenuEntry({ menu: 'board', command: 'app.update', order: 64, group: 'app' });
registerMenuEntry({ menu: 'board', command: 'app.install', order: 80, group: 'app' });
registerMenuEntry({ menu: 'board', command: 'app.about', order: 90, group: 'app' });

// ---------- start-up wiring ----------

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  watchInstall();
  followViewport();
  // A new version never loads by itself: say it is there, and wait to be asked.
  effect(() => {
    if (updateReady.value)
      toast('Update ready', 'Reload', () => void reloadToUpdate(), { sticky: true });
  });
  // Once the user has made something worth keeping, ask the browser to protect it.
  let asked = false;
  effect(() => {
    if (asked || saveState.value !== 'saving') return;
    asked = true;
    void keepStorage();
  });
}
