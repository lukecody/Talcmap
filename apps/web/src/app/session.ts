// The session: which board is open, the library behind it, and moving between the home screen
// and the editor. Start-up order: a board in the link, else the board open last time, else the
// demo on the very first run, else the home screen.

import { batch } from '@preact/signals';
import type { Board } from '@talcmap/core';
import { createBoard } from '@talcmap/core';
import { decodeBoard } from '../features/share-link/codec.js';
import { boardPicture, pictureProjection } from '../io/picture.js';
import { canvasBlob, svgImage } from '../io/raster.js';
import { importFile, importTypes } from '../io/registry.js';
import { openBasemap } from '../map/basemaps.js';
import { basemap, symbols } from '../map/view.js';
import { platform } from '../platform/index.js';
import type { Autosave } from '../state/autosave.js';
import { startAutosave } from '../state/autosave.js';
import { committedBoard, loadBoard } from '../state/board.js';
import type { Library } from '../state/library.js';
import { createLibrary } from '../state/library.js';
import { play, setBrief } from '../state/phases.js';
import { loadSettings } from '../state/settings.js';
import { brief, screen, sideOpen, saveState } from '../state/ui.js';
import { setTool } from '../tools/registry.js';
import { closeAllLayers } from '../ui/layer.js';
import { toast } from '../ui/toast.js';
import { resetBoardView } from './Board.js';

let lib: Library | null = null;
let autosave: Autosave | null = null;

/** The board library. Available after {@link boot}. */
export function library(): Library {
  if (!lib) throw new Error('The app has not started yet.');
  return lib;
}

function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the picture.'));
    reader.readAsDataURL(blob);
  });
}

/** Draws the small picture of a board for the home screen: a 320 x 224 JPEG as a data URL. */
export async function boardPreview(board: Board): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;
  const instance = await openBasemap(board);
  const width = 320;
  const height = 224;
  const base = await instance.snapshot({ width, height, scale: 2 });
  const svg = boardPicture({
    board,
    base,
    projection: pictureProjection(base.bounds, width, height),
    phaseId: board.phases[0]!.id,
    symbols: symbols.peek(),
    labels: false,
    marking: false,
  });
  const image = await svgImage(svg);
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const g = canvas.getContext('2d');
  if (!g) return undefined;
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  return blobDataUrl(await canvasBlob(canvas, 'image/jpeg', 0.8));
}

/** Shows a board in the editor. It must already be in the library. */
export async function showBoard(board: Board): Promise<void> {
  closeAllLayers();
  if (brief.peek()) setBrief(false);
  play(false);
  const instance = await openBasemap(board);
  batch(() => {
    resetBoardView();
    basemap.peek()?.dispose?.();
    loadBoard(board);
    autosave?.mark(board);
    basemap.value = instance;
    setTool('select');
    sideOpen.value = false;
    screen.value = 'editor';
  });
  document.title = `${board.title} · Talcmap`;
  await library().setLastOpened(board.id);
}

/** Opens a board from the library by id. Returns false when it is not there. */
export async function openBoardById(id: string): Promise<boolean> {
  const board = await library().load(id);
  if (!board) {
    toast('That board could not be opened');
    return false;
  }
  await showBoard(board);
  return true;
}

/** Finish pending writes before an incoming board can replace the editor. */
export async function saveBeforeSwitch(): Promise<void> {
  await flushAutosave();
  if (screen.peek() === 'editor' && saveState.peek() === 'failed') {
    throw new Error('Save or export the open board before switching. Storage may be full.');
  }
}

/** Adds a board from outside (a file or a link) to the library and opens it. */
export async function addAndShow(board: Board): Promise<void> {
  await saveBeforeSwitch();
  await showBoard(await library().add(board));
}

/** Saves the open board (with a fresh preview) and goes to the home screen. */
export async function goHome(): Promise<void> {
  closeAllLayers();
  if (screen.peek() === 'editor') {
    if (brief.peek()) setBrief(false);
    play(false);
    await autosave?.flush();
    const board = committedBoard.peek();
    try {
      await library().save(board);
      autosave?.mark(board);
    } catch {
      toast('Could not save the board on this device. Export a copy before leaving.');
      return;
    }
  }
  await library().setLastOpened(null);
  await library().refresh();
  screen.value = 'home';
  document.title = 'Talcmap';
}

/** Makes a new empty board on the Training Area and opens it. */
export async function newBoard(): Promise<void> {
  await addAndShow(createBoard());
}

/** Asks for a board file and opens it. Older boards are migrated as they are read. */
export async function openBoardFile(): Promise<void> {
  const file = await platform().openFile(importTypes());
  if (!file) return;
  try {
    const board = await importFile(file);
    await addAndShow(board);
    toast(`Opened ${board.title}`);
  } catch (error) {
    toast(`Couldn’t open that file: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Saves anything waiting. Call before the page goes away. */
export function flushAutosave(): Promise<void> {
  return autosave?.flush() ?? Promise.resolve();
}

/** Starts the app: settings, library, autosave, then the right first screen. */
export async function boot(): Promise<void> {
  const p = platform();
  await loadSettings(p.storage);
  if (p.storage.temporary)
    toast('Storage unavailable. Export your work before closing or reloading.');
  lib = createLibrary(p.storage, boardPreview);
  autosave = startAutosave(lib);

  const linked = await decodeBoard(p.takeLaunchFragment());
  await lib.refresh();
  if (linked) {
    // The demo still counts as seen: a link is not a first run of the library.
    await lib.seedOnFirstRun();
    await addAndShow(linked);
    toast(`Opened ${linked.title} from a link`);
    return;
  }
  const last = await lib.lastOpened();
  if (last && (await openBoardById(last))) return;
  const demo = await lib.seedOnFirstRun();
  if (demo) {
    await showBoard(demo);
    return;
  }
  await lib.refresh();
  screen.value = 'home';
}
