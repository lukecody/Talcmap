// Manual checks and optional startup checks share the signed updater.
import { platform } from '../../platform/index.js';
import { toast } from '../../ui/toast.js';
import { showDialog } from '../../app/slots.js';
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { flushAutosave } from '../../app/session.js';
import type { Bridge, DesktopInfo } from '../../platform/tauri.js';
import { DialogHeader } from '../../ui/index.js';

/** What the shell found. */
export type UpdateStatus =
  | { status: 'disabled' }
  | { status: 'current'; version: string }
  | { status: 'available'; version: string; current: string; notes?: string | null };

type View =
  | UpdateStatus
  | { status: 'checking' }
  | { status: 'installing' }
  | { status: 'failed'; why: string };

/** What the dialog says for each state. */
export function updateMessage(view: View, info: Pick<DesktopInfo, 'repository'>): string {
  switch (view.status) {
    case 'checking':
      return 'Checking…';
    case 'disabled':
      if (!info.repository)
        return 'Updates are off in this build. Visit talcmap.com/download for downloads.';
      return `Updates are not switched on in this build. New versions are at github.com/${info.repository}/releases.`;
    case 'current':
      return `Talcmap ${view.version} is the latest version.`;
    case 'available':
      return `Talcmap ${view.version} is ready. You have ${view.current}.`;
    case 'installing':
      return 'Installing. Talcmap will restart.';
    case 'failed':
      return `Couldn’t check for updates: ${view.why}`;
  }
}

const preference = 'desktop.checkUpdatesOnStart';
let checking: Promise<UpdateStatus> | undefined;
function check(bridge: Bridge): Promise<UpdateStatus> {
  return (checking ??= bridge.invoke<UpdateStatus>('update_check').finally(() => {
    checking = undefined;
  }));
}

export async function checkOnStartup(
  bridge: Bridge,
  info: Pick<DesktopInfo, 'updater' | 'selfTest'>,
): Promise<void> {
  if (!info.updater || info.selfTest) return;
  try {
    if ((await platform().storage.get<boolean>(preference)) !== true) return;
    const result = await check(bridge);
    if (result.status === 'available')
      toast(
        'Talcmap ' + result.version + ' is available',
        'Review',
        () => void showDialog('updates'),
      );
  } catch {
    // Offline launches stay quiet. A manual check reports the error.
  }
}

/** The Updates dialog: checks when it opens. */
export function UpdatesDialog(props: {
  bridge: Bridge;
  info: DesktopInfo;
  close: () => void;
}): JSX.Element {
  const { bridge, info, close } = props;
  const [view, setView] = useState<View>({ status: 'checking' });
  const [automatic, setAutomatic] = useState<boolean | null>(null);
  const [preferenceError, setPreferenceError] = useState(false);
  const fail = (error: unknown): void =>
    setView({ status: 'failed', why: error instanceof Error ? error.message : String(error) });
  useEffect(() => {
    check(bridge).then(setView, fail);
    if (info.updater)
      void platform()
        .storage.get<boolean>(preference)
        .then(
          (value) => setAutomatic(value === true),
          () => setPreferenceError(true),
        );
  }, []);
  const install = (): void => {
    setView({ status: 'installing' });
    void flushAutosave()
      .then(() => bridge.invoke('update_install'))
      .catch(fail);
  };
  return (
    <>
      <DialogHeader title="Updates" close={close} />
      <div class="k-db">
        <p class="t-update" data-update={view.status}>
          {updateMessage(view, info)}
        </p>
        {automatic !== null && (
          <label>
            <input
              type="checkbox"
              checked={automatic}
              onChange={(event) => {
                const next = event.currentTarget.checked;
                setAutomatic(next);
                void platform()
                  .storage.set(preference, next)
                  .then(
                    () => setPreferenceError(false),
                    () => {
                      setAutomatic(!next);
                      setPreferenceError(true);
                    },
                  );
              }}
            />{' '}
            Check talcmap.com for updates when Talcmap starts
          </label>
        )}
        {preferenceError && <p role="alert">Couldn’t access update preferences.</p>}
      </div>
      <div class="k-df">
        <span class="k-push" />
        <button type="button" class="k-btn" onClick={close}>
          Close
        </button>
        {view.status === 'available' && (
          <button type="button" class="k-btn primary" data-autofocus onClick={install}>
            Install and restart
          </button>
        )}
      </div>
    </>
  );
}
