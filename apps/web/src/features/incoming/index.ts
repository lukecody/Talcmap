// Boards that arrive from outside while the app is open: a .talc file opened with the installed
// app, a file dropped on the window, a board link pasted in. Each lands in the library as a new
// board and opens; nothing already there is overwritten.

import { isTyping } from '../../app/commands.js';
import { addAndShow, flushAutosave } from '../../app/session.js';
import { importFile, importers } from '../../io/registry.js';
import type { OpenedFile } from '../../platform/index.js';
import { fromFile } from '../../platform/web.js';
import { viewOnly } from '../../state/ui.js';
import { toast } from '../../ui/toast.js';
import { decodeBoard } from '../share-link/codec.js';

/** Opens files that arrived from outside. Replaceable: the desktop app links them to their path. */
export type FileOpener = (files: OpenedFile[]) => Promise<void>;

async function openAsNewBoards(files: OpenedFile[]): Promise<void> {
  for (const file of files) {
    try {
      const board = await importFile(file);
      // A change made in the last moment must reach the library before another board is shown.
      await flushAutosave();
      await addAndShow(board);
      toast(`Opened ${board.title}`);
    } catch (error) {
      toast(
        `Couldn’t open ${file.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

let opener: FileOpener = openAsNewBoards;

/** Replaces what happens to files that arrive. */
export function setFileOpener(next: FileOpener): void {
  opener = next;
}

/** Opens files that arrived from outside, one after another. The last one is left showing. */
export function openIncomingFiles(files: OpenedFile[]): Promise<void> {
  return files.length ? opener(files) : Promise.resolve();
}

/** True when some importer reads files with this name. */
export function isBoardFile(name: string): boolean {
  const lower = name.toLowerCase();
  return importers().some((i) => i.types.some((t) => t.extensions.some((e) => lower.endsWith(e))));
}

/** Finds a board link in pasted text: the part from `board=` on, or null. */
export function boardLinkIn(text: string): string | null {
  const match = /(?:^|[#\s])(board=[zj][\w-]+)\s*$/.exec(text.trim());
  return match ? match[1]! : null;
}

/** Opens the board in a pasted link. Resolves to false when the text is not a board link. */
export async function openPastedLink(text: string): Promise<boolean> {
  const fragment = boardLinkIn(text);
  if (!fragment) return false;
  const board = await decodeBoard(fragment);
  if (!board) {
    toast('That link does not hold a board');
    return true;
  }
  await flushAutosave();
  await addAndShow(board);
  toast(`Opened ${board.title} from a link`);
  return true;
}

// The File Handling API, where the installed app is launched with files. Not in TypeScript's DOM.
interface LaunchQueue {
  setConsumer(consumer: (params: { files?: readonly FileSystemFileHandle[] }) => void): void;
}

const hasFiles = (event: DragEvent): boolean =>
  !!event.dataTransfer && [...event.dataTransfer.types].includes('Files');

/** Starts listening for files and links arriving. Returns a function that stops. */
export function watchIncoming(target: Window = window): () => void {
  const queue = (target as unknown as { launchQueue?: LaunchQueue }).launchQueue;
  queue?.setConsumer((params) => {
    void (async () => {
      try {
        const files = await Promise.all((params.files ?? []).map((handle) => handle.getFile()));
        await openIncomingFiles(files.map(fromFile));
      } catch {
        toast('Could not read the file. Try opening it again from All boards.');
      }
    })();
  });

  const onDragOver = (event: DragEvent): void => {
    if (!hasFiles(event) || viewOnly.peek()) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };
  const onDrop = (event: DragEvent): void => {
    if (!hasFiles(event) || viewOnly.peek()) return;
    // Always claim the drop: otherwise the browser leaves the app to show the file.
    event.preventDefault();
    const dropped = [...(event.dataTransfer?.files ?? [])];
    const boards = dropped.filter((file) => isBoardFile(file.name));
    if (boards.length) void openIncomingFiles(boards.map(fromFile));
    else if (dropped.length) toast('Drop a board file (.talc) to open it');
  };
  const onPaste = (event: ClipboardEvent): void => {
    if (isTyping(event) || viewOnly.peek()) return;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!boardLinkIn(text)) return;
    event.preventDefault();
    void openPastedLink(text);
  };
  target.addEventListener('dragover', onDragOver);
  target.addEventListener('drop', onDrop);
  target.addEventListener('paste', onPaste);
  return () => {
    target.removeEventListener('dragover', onDragOver);
    target.removeEventListener('drop', onDrop);
    target.removeEventListener('paste', onPaste);
  };
}
