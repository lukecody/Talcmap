// State: the board store, what the user is looking at, and the library on the device.

export type { EditOptions } from './board.js';
export {
  board,
  canRedoEdit,
  canUndoEdit,
  cancelPreview,
  commitPreview,
  committedBoard,
  edit,
  loadBoard,
  preview,
  redoEdit,
  undoEdit,
} from './board.js';
export {
  brief,
  cursor,
  hover,
  phaseId,
  pin,
  playing,
  reducedMotion,
  saveState,
  screen,
  select,
  selectedId,
  selection,
  sideOpen,
  toolId,
  tween,
} from './ui.js';
export { currentPhaseIndex, goPhase, play, setBrief, stepPhase } from './phases.js';
export type { Library, LibraryEntry, PreviewRenderer } from './library.js';
export { createLibrary, entries } from './library.js';
export type { Autosave } from './autosave.js';
export { AUTOSAVE_MS, startAutosave } from './autosave.js';
