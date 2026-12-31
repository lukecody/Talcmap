// The panel at the side of the board: the active tool's panel if it has one (the unit builder),
// otherwise the inspector registered for the selected item's kind.

import { computed } from '@preact/signals';
import type { JSX } from 'preact';
import { findItem, findTalc, isLocked } from '@talcmap/core';
import { board } from '../state/board.js';
import { canEdit, select, selectedId, toolId } from '../state/ui.js';
import { tool as toolById } from '../tools/registry.js';
import { Icon } from '../ui/Icon.js';
import { command, runCommand, shortcutLabel } from './commands.js';
import { inspectorFor, slotsVersion } from './slots.js';
import './inspector.css';

/** True while the side panel is on screen, so the board can make room for it. */
export const inspectorShowing = computed(() => {
  const active = toolById(toolId.value);
  if (canEdit() && active?.Panel && (active.panelOpen?.() ?? true)) return true;
  return selectedId.value !== null && !!findItem(board.value, selectedId.value);
});

/** The side panel. Renders nothing when there is nothing to show. */
export function Inspector(): JSX.Element | null {
  void slotsVersion.value;
  const readOnly = !canEdit();
  const active = readOnly ? undefined : toolById(toolId.value);
  const Panel = active?.Panel && (active.panelOpen?.() ?? true) ? active.Panel : undefined;
  if (Panel) {
    return (
      <aside class="k-panel t-insp" aria-label={active?.label ?? 'Tool'}>
        <Panel />
      </aside>
    );
  }
  const id = selectedId.value;
  const item = id ? findItem(board.value, id) : undefined;
  if (!item) return null;
  const def = inspectorFor(item.kind);
  const talc = findTalc(board.value, typeof item.talc === 'string' ? item.talc : '');
  const fixed = readOnly || !!talc?.locked;
  const movable = !fixed && !isLocked(item);
  const heading = def
    ? typeof def.heading === 'function'
      ? def.heading(item)
      : def.heading
    : 'Mark';
  return (
    <aside class="k-panel t-insp t-inspector" aria-label={heading}>
      <div class="k-ph">
        <span class="t-kind">{heading}</span>
        <span class="k-push" />
        {movable && def?.canDuplicate && (
          <button
            type="button"
            class="k-mini"
            data-tip="Duplicate"
            data-key={shortcutLabel(command('edit.duplicate')?.shortcut)}
            aria-label="Duplicate"
            onClick={() => runCommand('edit.duplicate')}
          >
            <Icon name="copy" size={16} />
          </button>
        )}
        {movable && (
          <button
            type="button"
            class="k-mini"
            data-tip="Delete"
            data-key={shortcutLabel(command('edit.delete')?.shortcut)}
            aria-label="Delete"
            onClick={() => runCommand('edit.delete')}
          >
            <Icon name="bin" size={16} />
          </button>
        )}
        <button
          type="button"
          class="k-mini"
          data-tip="Close inspector"
          data-key="Esc"
          aria-label="Close"
          onClick={() => select(null)}
        >
          <Icon name="x" size={16} />
        </button>
      </div>
      <div class="k-pb" key={item.id}>
        {talc?.locked && !readOnly && (
          <p class="t-lock-note">
            <Icon name="lock" size={16} />
            <span>
              Unlock the <b>{talc.name}</b> talc to edit this mark.
            </span>
          </p>
        )}
        {def ? (
          <def.Body item={item} readOnly={fixed} />
        ) : (
          <p class="k-note">
            This mark was made with a newer version of Talcmap. It is kept as it is.
          </p>
        )}
      </div>
    </aside>
  );
}
