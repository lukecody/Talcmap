// The home screen: every board on this device, newest first.

import { signal } from '@preact/signals';
import { serialiseBoard } from '@talcmap/core';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { slug } from '../io/registry.js';
import { TALC_FILE, platform } from '../platform/index.js';
import type { LibraryEntry } from '../state/library.js';
import { entries } from '../state/library.js';
import { APP_NAME, APP_TAGLINE, LOGO } from '../ui/brand.js';
import { MenuItem, MenuSeparator } from '../ui/controls.js';
import { Icon } from '../ui/Icon.js';
import { openMenu } from '../ui/layer.js';
import { toast } from '../ui/toast.js';
import { runCommand } from './commands.js';
import { library, openBoardById } from './session.js';

const renaming = signal<string | null>(null);

/** A date as people say it: `Today 14:05`, `Yesterday`, `3 Mar 2026`. */
export function friendlyDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86_400_000);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

async function exportEntry(id: string): Promise<void> {
  const board = await library().load(id);
  if (!board) return;
  const saved = await platform().saveFile({
    name: `${slug(board.title)}.talc`,
    type: TALC_FILE,
    data: serialiseBoard(board, 1),
  });
  if (saved) toast('Board file saved');
}

async function removeEntry(entry: LibraryEntry): Promise<void> {
  const board = await library().remove(entry.id);
  toast(`Deleted ${entry.title}`, 'Undo', () => {
    if (board) void library().save(board);
  });
}

function cardMenu(anchor: Element, entry: LibraryEntry): void {
  openMenu(
    anchor,
    (close) => {
      const act = (fn: () => void) => () => {
        close();
        fn();
      };
      return (
        <>
          <MenuItem icon="edit" label="Rename" onSelect={act(() => (renaming.value = entry.id))} />
          <MenuItem
            icon="copy"
            label="Duplicate"
            onSelect={act(() => void library().duplicate(entry.id))}
          />
          <MenuItem
            icon="down"
            label="Export board file"
            onSelect={act(() => void exportEntry(entry.id))}
          />
          <MenuSeparator />
          <MenuItem icon="bin" label="Delete" onSelect={act(() => void removeEntry(entry))} />
        </>
      );
    },
    { label: `More for ${entry.title}`, align: 'right', minWidth: 210 },
  );
}

function RenameField({ entry }: { entry: LibraryEntry }): JSX.Element {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (keep: boolean): void => {
    if (done.current) return;
    done.current = true;
    const title = ref.current?.value ?? '';
    renaming.value = null;
    if (keep) void library().rename(entry.id, title);
  };
  return (
    <input
      class="k-in t-rename"
      ref={ref}
      aria-label="Board name"
      defaultValue={entry.title}
      maxLength={60}
      onKeyDown={(event) => {
        if (event.key === 'Enter') finish(true);
        if (event.key === 'Escape') {
          event.stopPropagation();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
    />
  );
}

function Card({ entry }: { entry: LibraryEntry }): JSX.Element {
  const marks = `${entry.items} mark${entry.items === 1 ? '' : 's'} · ${entry.phases} phase${entry.phases === 1 ? '' : 's'}`;
  return (
    <li class="t-card">
      <button
        type="button"
        class="t-cardmain"
        aria-label={`Open ${entry.title}`}
        onClick={() => void openBoardById(entry.id)}
      >
        <span class="t-thumb">
          {entry.preview ? <img src={entry.preview} alt="" /> : <Icon name="layers" size={28} />}
        </span>
      </button>
      <div class="t-cardfoot">
        {renaming.value === entry.id ? (
          <RenameField entry={entry} />
        ) : (
          <b title={entry.title}>{entry.title}</b>
        )}
        <button
          type="button"
          class="k-mini"
          aria-label={`More for ${entry.title}`}
          aria-haspopup="menu"
          onClick={(event) => cardMenu(event.currentTarget, entry)}
        >
          <Icon name="dots" size={16} />
        </button>
      </div>
      <small class="t-cardmeta">
        <span>{marks}</span>
        <time dateTime={entry.modified}>{friendlyDate(entry.modified)}</time>
      </small>
    </li>
  );
}

/** The board library. */
export function Home(): JSX.Element {
  const list = entries.value;
  return (
    <main class="t-home">
      <header class="t-homehead">
        <span class="k-logo" dangerouslySetInnerHTML={{ __html: LOGO }} />
        <div class="t-hometitle">
          <b>{APP_NAME}</b>
          <small>{APP_TAGLINE}</small>
        </div>
        <span class="k-push" />
        <button
          type="button"
          class="k-btn t-open-file"
          aria-label="Open a file"
          onClick={() => runCommand('board.open-file')}
        >
          <Icon name="upload" />
          <span class="t-l">Open a file</span>
        </button>
        <button type="button" class="k-btn primary" onClick={() => runCommand('board.new')}>
          <Icon name="plus" />
          <span>New board</span>
        </button>
      </header>
      <div class="pl-home">
        <h1 class="t-homeh">Boards</h1>
        <button type="button" class="k-btn" onClick={() => runCommand('planning.examples')}>
          <Icon name="layers" />
          Example boards
        </button>
      </div>
      {list.length ? (
        <ul class="t-cards">
          {list.map((entry) => (
            <Card key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <p class="t-empty">No boards yet.</p>
      )}
      <p class="t-homefoot">
        {platform().storage.temporary ? (
          <strong role="alert">Temporary storage. Export your boards before closing.</strong>
        ) : (
          <>
            <Icon name="tick" size={14} />
            Boards are kept on this device.
          </>
        )}
      </p>
    </main>
  );
}
