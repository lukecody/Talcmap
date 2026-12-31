// The keyboard: Escape backs out of whatever is innermost; every other key goes to the active
// tool first and then to the command table.

import { cancelPreview } from '../state/board.js';
import { setBrief } from '../state/phases.js';
import { brief, select, selection, sideOpen, toolId, viewOnly } from '../state/ui.js';
import { activeTool, setTool } from '../tools/registry.js';
import { closeTopLayer, layerOpen } from '../ui/layer.js';
import { isTyping, runShortcut } from './commands.js';
import { focusSearchBox } from './Header.js';

function onKeyDown(event: KeyboardEvent): void {
  const typing = isTyping(event);
  if (event.key === 'Escape') {
    if (closeTopLayer()) return;
    if (typing) {
      (event.target as HTMLElement).blur();
      return;
    }
    if (activeTool()?.onKey?.(event)) return;
    cancelPreview();
    if (toolId.value !== 'select' && !viewOnly.value) return setTool('select');
    if (selection.value.length) return select(null);
    if (brief.value && !viewOnly.value) return setBrief(false);
    if (sideOpen.value) sideOpen.value = false;
    return;
  }
  // Space and Enter on a focused button press that button; they are not shortcuts there.
  const el = event.target as HTMLElement | null;
  if ((event.key === ' ' || event.key === 'Enter') && el?.closest('button, a, summary')) return;
  // A dialog or menu has the keyboard: only commands that say they work in fields may run.
  const guarded = typing || layerOpen.value;
  if (!guarded) {
    if (event.key === '/' && !event.metaKey && !event.ctrlKey && !brief.value && !viewOnly.value) {
      event.preventDefault();
      focusSearchBox();
      return;
    }
    if (!brief.value && activeTool()?.onKey?.(event)) {
      event.preventDefault();
      return;
    }
  }
  if (runShortcut(event, guarded)) event.preventDefault();
}

/** Starts listening for keys. Returns a function that stops. */
export function attachKeys(target: Document = document): () => void {
  target.addEventListener('keydown', onKeyDown);
  return () => target.removeEventListener('keydown', onKeyDown);
}
