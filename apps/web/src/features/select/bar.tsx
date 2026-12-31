// The selection bar: one mark shares actions with the inspector, groups use this bar alone.
import { BarGrip } from '../../app/BarGrip.js';
import type { JSX } from 'preact';
import { findItem, isLocked } from '@talcmap/core';
import { command, commandEnabled, runCommand, shortcutLabel } from '../../app/commands.js';
import { registerBoardWidget } from '../../app/slots.js';
import { board } from '../../state/board.js';
import { canEdit, selection, toolId } from '../../state/ui.js';
import { Icon } from '../../ui/Icon.js';
import './select.css';

function Action({ id, icon, label }: { id: string; icon: string; label: string }): JSX.Element {
  const keys = shortcutLabel(command(id)?.shortcut);
  return (
    <button
      type="button"
      class="t-tool sm"
      data-command={id}
      aria-label={label}
      data-tip={label}
      data-key={keys}
      disabled={!commandEnabled(id)}
      onClick={() => runCommand(id)}
    >
      <Icon name={icon} size={16} />
      <span>{label}</span>
    </button>
  );
}

function SelectionBar(): JSX.Element | null {
  const ids = selection.value;
  if (!canEdit() || toolId.value !== 'select' || !ids.length) return null;
  const items = ids.map((id) => findItem(board.value, id)).filter((item) => !!item);
  if (!items.length) return null;
  const locks = items.filter(isLocked).length;
  const locked = locks === items.length;
  const several = items.length > 1;
  return (
    <div class="s-bar" role="toolbar" aria-label="Selection">
      <BarGrip name="Selection" />
      {(several || locked) && (
        <span class="s-count" role="status">
          {several ? `${items.length} selected` : 'Locked'}
          {several && locks > 0 && <span> · {locks} locked</span>}
        </span>
      )}
      <Action id="view.fit-selection" icon="fit" label="Fit selection" />
      {!locked && (
        <>
          {several && <Action id="edit.duplicate" icon="copy" label="Duplicate" />}
          <Action id="edit.forward" icon="front" label="Bring forward" />
          <Action id="edit.backward" icon="back" label="Send backward" />
        </>
      )}
      <Action
        id="edit.lock"
        icon={locked ? 'unlock' : 'lock'}
        label={locked ? 'Unlock' : 'Lock in place'}
      />
      {several && !locked && <Action id="edit.delete" icon="bin" label="Delete" />}
    </div>
  );
}

registerBoardWidget({ id: 'selection-bar', order: 60, Component: SelectionBar });
