// Talcs: the list in the side panel. Show, hide, solo, lock, rename, reorder, delete and pick the
// one new marks go on.

import { TalcPresets } from './presets.js';
import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Talc } from '@talcmap/core';
import {
  addTalc,
  deleteTalc,
  newId,
  renameTalc,
  reorderTalc,
  setActiveTalc,
  showAllTalcs,
  soloTalc,
  toggleTalc,
  updateTalc,
} from '@talcmap/core';
import { registerCommand, runCommand } from '../../app/commands.js';
import { registerSidebarSection } from '../../app/slots.js';
import { board, edit, undoEdit } from '../../state/board.js';
import { canEdit } from '../../state/ui.js';
import { Icon, MenuItem, MenuSeparator, openMenu, toast } from '../../ui/index.js';

const renaming = signal<string | null>(null);

function Rename({ talc }: { talc: Talc }): JSX.Element {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (keep: boolean): void => {
    if (done.current) return;
    done.current = true;
    const name = ref.current?.value.trim() ?? '';
    renaming.value = null;
    if (keep && name && name !== talc.name) edit((b) => renameTalc(b, talc.id, name));
  };
  return (
    <input
      class="k-in t-rename"
      ref={ref}
      aria-label="Talc name"
      defaultValue={talc.name}
      maxLength={30}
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

function talcMenu(anchor: Element, talc: Talc): void {
  const doc = board.value;
  const index = doc.talcs.findIndex((t) => t.id === talc.id);
  const marks = doc.items.filter((item) => item.talc === talc.id).length;
  openMenu(
    anchor,
    (close) => {
      const act = (fn: () => void) => () => {
        close();
        fn();
      };
      return (
        <>
          <MenuItem
            icon="edit"
            label="Rename"
            onSelect={act(() => {
              renaming.value = talc.id;
            })}
          />
          <MenuItem
            icon="eye"
            label="Show only this talc"
            onSelect={act(() => edit((b) => soloTalc(b, talc.id)))}
          />
          <MenuItem icon="layers" label="Show all talcs" onSelect={act(() => edit(showAllTalcs))} />
          <MenuItem
            icon="lock"
            label={talc.locked ? 'Unlock' : 'Lock'}
            onSelect={act(() => edit((b) => updateTalc(b, talc.id, { locked: !talc.locked })))}
          />
          <MenuSeparator />
          <MenuItem
            icon="up"
            label="Move up"
            disabled={index >= doc.talcs.length - 1}
            onSelect={act(() => edit((b) => reorderTalc(b, talc.id, index + 1)))}
          />
          <MenuItem
            icon="chev"
            label="Move down"
            disabled={index <= 0}
            onSelect={act(() => edit((b) => reorderTalc(b, talc.id, index - 1)))}
          />
          {doc.talcs.length > 1 && (
            <>
              <MenuSeparator />
              <MenuItem
                icon="bin"
                label={`Delete talc${marks ? ` and its ${marks} mark${marks > 1 ? 's' : ''}` : ''}`}
                onSelect={act(() => {
                  if (edit((b) => deleteTalc(b, talc.id))) {
                    toast(`Deleted ${talc.name}`, 'Undo', () => void undoEdit());
                  }
                })}
              />
            </>
          )}
        </>
      );
    },
    { label: `More for ${talc.name}`, align: 'right', minWidth: 220 },
  );
}

function TalcList(): JSX.Element {
  const doc = board.value;
  const counts = new Map<string, number>();
  for (const item of doc.items) {
    if (typeof item.talc === 'string') counts.set(item.talc, (counts.get(item.talc) ?? 0) + 1);
  }
  // Top talc first, as a stack of talcs is read.
  const list = [...doc.talcs].reverse();
  return (
    <div class="t-list">
      {list.map((talc) => (
        <div
          class={`t-row${talc.on ? '' : ' off'}`}
          key={talc.id}
          aria-current={talc.id === doc.active ? 'true' : undefined}
        >
          <button
            type="button"
            class="k-mini"
            aria-label={`${talc.on ? 'Hide' : 'Show'} ${talc.name}`}
            aria-pressed={talc.on}
            data-tip={talc.on ? 'Hide layer' : 'Show layer'}
            onClick={() => edit((b) => toggleTalc(b, talc.id))}
          >
            <Icon name={talc.on ? 'eye' : 'eyeoff'} size={16} />
          </button>
          {renaming.value === talc.id ? (
            <Rename talc={talc} />
          ) : (
            <button
              type="button"
              class="t-name"
              data-tip="Double-click to rename"
              onClick={() => edit((b) => setActiveTalc(b, talc.id))}
              onDblClick={() => {
                renaming.value = talc.id;
              }}
            >
              <span class="t-cut">{talc.name}</span>
              {talc.locked && <Icon name="lock" size={13} />}
            </button>
          )}
          <span class="k-count">{counts.get(talc.id) ?? 0}</span>
          <button
            type="button"
            class="k-mini t-rowact"
            aria-label={`More for ${talc.name}`}
            aria-haspopup="menu"
            onClick={(event) => talcMenu(event.currentTarget, talc)}
          >
            <Icon name="dots" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

function AddTalc(): JSX.Element {
  return (
    <div class="t-talc-actions">
      <TalcPresets />
      <button
        type="button"
        class="k-mini"
        data-tip="Add an empty layer"
        aria-label="New talc"
        onClick={() => runCommand('talc.add')}
      >
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

registerSidebarSection({
  id: 'talcs',
  title: 'Talcs',
  icon: 'layers',
  order: 10,
  Body: TalcList,
  Action: AddTalc,
});

registerCommand({
  id: 'talc.add',
  title: 'New talc',
  group: 'Talcs',
  icon: 'plus',
  when: canEdit,
  run() {
    const id = newId('t');
    if (edit((b) => addTalc(b, { id }))) renaming.value = id;
  },
});

registerCommand({
  id: 'talc.show-all',
  title: 'Show all talcs',
  group: 'Talcs',
  icon: 'layers',
  run: () => void edit(showAllTalcs),
});
