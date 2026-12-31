// The two things worth saying on a real-map board: how to get somewhere on a new one, and why
// the map is empty when there is no pack for the ground in view and nothing may be fetched.

import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { showDialog } from '../../../app/slots.js';
import { runCommand } from '../../../app/commands.js';
import { platform } from '../../../platform/index.js';
import { board } from '../../../state/board.js';
import { canEdit } from '../../../state/ui.js';
import { Icon } from '../../../ui/index.js';
import { download } from '../packs/download.js';
import { packs } from '../packs/library.js';
import { activeMap, nothingHere } from '../provider.js';
import { framing } from '../state.js';

const HINT_KEY = 'maps/hint-seen';
const hintSeen = signal<boolean | null>(null);

function loadHint(): void {
  if (hintSeen.peek() !== null) return;
  hintSeen.value = false;
  void platform()
    .storage.get<boolean>(HINT_KEY)
    .then((seen) => {
      if (seen) hintSeen.value = true;
    })
    .catch(() => undefined);
}

function dismissHint(): void {
  hintSeen.value = true;
  void platform()
    .storage.set(HINT_KEY, true)
    .catch(() => undefined);
}

/** The board widget. */
export function NoticeWidget(): JSX.Element | null {
  if (!activeMap.value || framing.value || download.value) return null;
  if (nothingHere.value) {
    return (
      <div class="m-notice" role="status">
        <span>No offline map here.</span>
        <button type="button" class="t-hbtn" onClick={() => runCommand('maps.offline')}>
          Offline maps
        </button>
      </div>
    );
  }
  loadHint();
  if (
    hintSeen.value !== false ||
    activeMap.value.kind !== 'topo' ||
    packs.value.length > 0 ||
    board.value.items.length > 0 ||
    !canEdit()
  ) {
    return null;
  }
  return (
    <div class="m-notice" role="status">
      <button type="button" class="t-hbtn" onClick={() => showDialog('places')}>
        Search for a place
      </button>
      <button
        type="button"
        class="t-hbtn"
        onClick={() => {
          dismissHint();
          runCommand('maps.download');
        }}
      >
        Download this area
      </button>
      <button type="button" class="t-hx" aria-label="Dismiss" onClick={dismissHint}>
        <Icon name="x" size={15} />
      </button>
    </div>
  );
}
