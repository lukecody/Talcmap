// Boards and real files in the desktop app.
//
// The rule: every board lives in the on-device library and is autosaved there, exactly as in
// the browser. A file on disk is only ever written when the user chooses Save or Save As.
// Opening a .talc links the board to that file, so Save writes back to it; the title bar shows
// when the file is behind. Nothing is overwritten without asking: Save checks that the file is
// still as Talcmap last saw it, and opening a file that changed elsewhere never discards
// changes made here (see `decideOpen`).

import { computed, effect, signal } from '@preact/signals';
import { serialiseBoard } from '@talcmap/core';
import {
  addAndShow,
  flushAutosave,
  library,
  saveBeforeSwitch,
  showBoard,
} from '../../app/session.js';
import { importFile, importTypes, slug } from '../../io/registry.js';
import type { DiskFiles, OpenedFile, RecentFile } from '../../platform/index.js';
import { TALC_FILE, platform } from '../../platform/index.js';
import { stampOf } from '../../platform/stamp.js';
import type { Bridge } from '../../platform/tauri.js';
import { committedBoard } from '../../state/board.js';
import { saveState, screen } from '../../state/ui.js';
import { toast } from '../../ui/toast.js';
import type { FileLink } from './links.js';
import { decideOpen, linkForPath, readLink, removeLink, writeLink } from './links.js';

/** Notes a step for the self-test's report (the list only exists in a self-test). */
function trail(step: string): void {
  (window as unknown as { __talcmapTrail?: string[] }).__talcmapTrail?.push(step);
}

/** The file the open board is linked to, or null. */
export const link = signal<FileLink | null>(null);

/** Files opened or saved lately, newest first. */
export const recent = signal<RecentFile[]>([]);

/** True when the open board has changes its file does not have yet. */
export const edited = computed(
  () =>
    screen.value === 'editor' &&
    link.value !== null &&
    committedBoard.value.modified !== link.value.modified,
);

const why = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function disk(): DiskFiles {
  const files = platform().files;
  if (!files) throw new Error('This platform has no files.');
  return files;
}

/** Board files and the operations on them. */
export interface DesktopFiles {
  /** Opens files from disk, one after another; the last is left showing. */
  open(files: OpenedFile[]): Promise<void>;
  /** Asks for a file and opens it. */
  pick(): Promise<void>;
  /** Writes the open board to its file, or asks where when it has none. False when not saved. */
  save(): Promise<boolean>;
  /** Asks where to save the open board, and links it to that file. False when not saved. */
  saveAs(): Promise<boolean>;
  /** Shows the open board's file in Finder or Explorer. */
  reveal(): Promise<void>;
  /** Opens the recent file at an index. */
  openRecent(index: number): Promise<void>;
  /** Empties the recent list. */
  clearRecent(): Promise<void>;
  /**
   * Call before the window closes: saves what is pending and, when the file is behind, asks
   * whether to save it. Resolves to false when the user cancelled.
   */
  settle(): Promise<boolean>;
}

/** Sets up board files for the desktop app. */
export function desktopFiles(bridge: Bridge): DesktopFiles {
  const storage = platform().storage;

  // Follow the open board: load its link when another board is shown.
  let following = '';
  effect(() => {
    const id = screen.value === 'editor' ? committedBoard.value.id : '';
    if (id === following) return;
    following = id;
    link.value = null;
    if (id)
      void readLink(storage, id).then((found) => {
        if (following === id) link.value = found;
      });
  });

  let recentRequest = 0;
  const refreshRecent = async (): Promise<void> => {
    const request = ++recentRequest;
    const list = await disk()
      .recent()
      .catch(() => []);
    // A network share can delay an older listing past Clear or a newer Save.
    if (request === recentRequest) recent.value = list;
  };
  const noteRecent = async (path: string): Promise<void> => {
    if (recent.peek()[0]?.path === path) return;
    await bridge.invoke('files_note_recent', { path });
    // Updating the menu should never hold up Save, closing or opening a board.
    void refreshRecent();
  };
  /** Links a board to a file. The stored link is written first, so the effect above finds it. */
  const setLink = async (boardId: string, next: FileLink): Promise<void> => {
    await writeLink(storage, boardId, next);
    if (following === boardId) link.value = next;
  };

  const openOne = async (file: OpenedFile): Promise<void> => {
    // A change made in the last moment must reach the library before another board is shown.
    trail(`open ${file.name}: saving what is pending`);
    await saveBeforeSwitch();
    trail(`open ${file.name}: reading`);
    const bytes = await file.bytes();
    trail(`open ${file.name}: ${bytes.length} bytes, importing`);
    const board = await importFile({
      name: file.name,
      bytes: () => Promise.resolve(bytes),
      text: () => Promise.resolve(new TextDecoder().decode(bytes)),
    });
    const path = file.path;
    // Only Talcmap's own files are linked: Save must never write a board over another format.
    if (!path || !/\.talc$/i.test(file.name)) {
      await addAndShow(board);
      toast(`Opened ${board.title}`);
      return;
    }
    const fileStamp = stampOf(bytes);
    const known = await linkForPath(storage, path);
    const mine = known ? await library().load(known.boardId) : null;
    const decision = decideOpen({
      link: known?.link ?? null,
      fileStamp,
      libraryModified: mine?.modified ?? null,
    });
    trail(`open ${file.name}: ${decision}`);
    const fresh: FileLink = { path, name: file.name, stamp: fileStamp, modified: board.modified };
    if (decision === 'show' && mine) {
      const showing = screen.peek() === 'editor' && committedBoard.peek().id === mine.id;
      if (!showing) await showBoard(mine);
      toast(`Opened ${mine.title}`);
    } else if (decision === 'replace' && mine) {
      const next = { ...board, id: mine.id };
      await library().save(next);
      await setLink(next.id, fresh);
      await showBoard(next);
      toast(`Opened ${next.title}`);
    } else {
      if (known) await removeLink(storage, known.boardId);
      const stored = await library().add(board);
      await writeLink(storage, stored.id, fresh);
      await showBoard(stored);
      toast(
        decision === 'add-unlink'
          ? `${file.name} had changed, so it opened as a new board. Yours is still in All boards.`
          : `Opened ${stored.title}`,
      );
    }
    trail(`open ${file.name}: shown`);
    await noteRecent(path);
    trail(`open ${file.name}: done`);
  };

  const open = async (files: OpenedFile[]): Promise<void> => {
    for (const file of files) {
      try {
        await openOne(file);
      } catch (error) {
        toast(`Couldn’t open ${file.name}: ${why(error)}`);
      }
    }
  };

  const saveAs = async (): Promise<boolean> => {
    await flushAutosave();
    const board = committedBoard.peek();
    try {
      const saved = await disk().saveAs({
        name: link.peek()?.name ?? `${slug(board.title)}.talc`,
        type: TALC_FILE,
        data: serialiseBoard(board, 1),
      });
      if (!saved) return false;
      await setLink(board.id, { ...saved, modified: board.modified });
      await noteRecent(saved.path);
      toast(`Saved ${saved.name}`);
      return true;
    } catch (error) {
      toast(`Couldn’t save the file: ${why(error)}`);
      return false;
    }
  };

  const save = async (): Promise<boolean> => {
    await flushAutosave();
    const board = committedBoard.peek();
    const current = link.peek();
    if (!current) return saveAs();
    const text = serialiseBoard(board, 1);
    let result = await disk().write(current.path, text, { expect: current.stamp });
    if (!result.ok && result.reason === 'changed') {
      const replace = await bridge.invoke<boolean>('dialog_confirm', {
        title: `“${current.name}” has changed on disk`,
        message: 'It was changed outside Talcmap since you opened it. Replace it with this board?',
        ok: 'Replace',
      });
      if (!replace) return false;
      result = await disk().write(current.path, text);
    }
    if (!result.ok) {
      toast(`Couldn’t save ${current.name}: ${result.message}`, 'Save as…', () => void saveAs());
      return false;
    }
    await setLink(board.id, { ...current, stamp: result.stamp, modified: board.modified });
    await noteRecent(current.path);
    toast(`Saved ${current.name}`);
    return true;
  };

  let settling: Promise<boolean> | null = null;
  const settleOnce = async (): Promise<boolean> => {
    await flushAutosave();
    if (storage.temporary || (screen.peek() === 'editor' && saveState.peek() === 'failed')) {
      return bridge.invoke<boolean>('dialog_confirm', {
        title: 'Close without saving to the library?',
        message: 'You may lose changes. Cancel and export a board file to keep a copy.',
        ok: 'Close anyway',
      });
    }
    const current = link.peek();
    if (!current || !edited.peek()) return true;
    const answer = await bridge.invoke<'save' | 'discard' | 'cancel'>('dialog_ask_save', {
      name: current.name,
    });
    if (answer === 'cancel') return false;
    return answer === 'save' ? save() : true;
  };

  void refreshRecent();
  return {
    open,
    async pick() {
      const file = await platform().openFile(importTypes());
      if (file) await open([file]);
    },
    save,
    saveAs,
    async reveal() {
      const current = link.peek();
      if (!current) return;
      try {
        await disk().reveal(current.path);
      } catch (error) {
        toast(`Couldn’t show the file: ${why(error)}`);
      }
    },
    async openRecent(index) {
      const file = recent.peek()[index];
      if (!file) return;
      try {
        await open([await disk().read(file.path)]);
      } catch (error) {
        toast(`Couldn’t open ${file.name}: ${why(error)}`);
        await refreshRecent();
      }
    },
    async clearRecent() {
      await disk().clearRecent();
      await refreshRecent();
    },
    settle() {
      // One question at a time, however often close is pressed.
      settling ??= settleOnce().finally(() => {
        settling = null;
      });
      return settling;
    },
  };
}
