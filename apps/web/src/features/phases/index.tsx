// Phases: the list in the side panel, the bar above the map, the caption in brief mode, the
// dialog that edits one, and the commands that step and play.

import { BarGrip } from '../../app/BarGrip.js';
import type { JSX } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  addPhase,
  deletePhase,
  findPhase,
  newId,
  phaseIndex,
  reorderPhase,
  updatePhase,
} from '@talcmap/core';
import { registerCommand, runCommand } from '../../app/commands.js';
import {
  registerBoardWidget,
  registerDialog,
  registerSidebarSection,
  showDialog,
} from '../../app/slots.js';
import { basemap, projection } from '../../map/view.js';
import { board, edit, undoEdit } from '../../state/board.js';
import { currentPhaseIndex, goPhase, play, stepPhase } from '../../state/phases.js';
import { brief, canEdit, phaseId, playing, sideOpen } from '../../state/ui.js';
import { DialogHeader, Icon, toast } from '../../ui/index.js';

function PhaseList(): JSX.Element {
  const doc = board.value;
  return (
    <div class="t-list">
      {doc.phases.map((phase, i) => (
        <div
          class="t-row"
          key={phase.id}
          aria-current={phase.id === phaseId.value ? 'true' : undefined}
        >
          <button
            type="button"
            class="t-name t-pname"
            onClick={() => {
              goPhase(phase.id);
              sideOpen.value = false;
            }}
          >
            <span class="t-pn">{i}</span>
            <span class="t-cut">{phase.name}</span>
          </button>
          <button
            type="button"
            class="k-mini t-rowact"
            aria-label={`Edit phase ${i}, ${phase.name}`}
            data-tip="Edit phase details"
            onClick={() => showDialog('phase', phase.id)}
          >
            <Icon name="edit" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

function AddPhase(): JSX.Element {
  return (
    <button
      type="button"
      class="k-mini"
      data-tip="Insert next phase"
      aria-label="Add a phase"
      onClick={() => runCommand('phase.add')}
    >
      <Icon name="plus" size={16} />
    </button>
  );
}

// Only use the blank margin above fitted training ground. A pan or zoom can
// reclaim it, and a world map has no margin to spare.
function PhaseNote({ note }: { note: string }): JSX.Element | null {
  const map = basemap.value;
  const p = projection.value;
  if (!map?.grid || !p || p.width > 900 || brief.value) return null;
  const north = p.project([map.bounds[0], map.bounds[3]])[1];
  if (north < 218) return null;
  return <p class="t-phase-note">{note}</p>;
}

function PhaseBar(): JSX.Element {
  const doc = board.value;
  const index = currentPhaseIndex();
  const on = playing.value;
  const phase = doc.phases[index];
  const strip = useRef<HTMLDivElement>(null);
  // Following a phase with the keyboard or playback must also reveal its tab on narrow boards.
  useLayoutEffect(() => {
    const row = strip.current;
    if (!row) return;
    const reveal = () => {
      const active = row.querySelector('button[aria-pressed="true"]');
      if (!active) return;
      const tab = active.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      if (tab.left < bounds.left || tab.right > bounds.right) {
        row.scrollLeft += tab.left - bounds.left - Math.max(0, (bounds.width - tab.width) / 2);
      }
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    reveal();
    return () => observer.disconnect();
  }, [index]);
  return (
    <div class="t-phase" role="group" aria-label="Phases">
      <BarGrip name="Phases" />
      <span class="t-phase-name" aria-hidden="true">
        {phase?.name}
      </span>
      {phase?.note && <PhaseNote note={phase.note} />}
      <button
        type="button"
        class="t-tool sm"
        aria-label="Previous phase"
        data-tip="Previous phase"
        data-key="←"
        disabled={index <= 0}
        onClick={() => stepPhase(-1)}
      >
        <Icon name="prev" size={16} />
      </button>
      <div class="t-pseg" ref={strip}>
        {doc.phases.map((phase, i) => (
          <button
            type="button"
            key={phase.id}
            aria-pressed={phase.id === phaseId.value}
            aria-label={`Phase ${i}: ${phase.name}`}
            data-tip={phase.name}
            onClick={() => goPhase(phase.id)}
          >
            <b>{i}</b>
            <span>{phase.name}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        class="t-tool sm"
        aria-label="Next phase"
        data-tip="Next phase"
        data-key="→"
        disabled={index >= doc.phases.length - 1}
        onClick={() => stepPhase(1)}
      >
        <Icon name="next" size={16} />
      </button>
      <button
        type="button"
        class="t-play"
        data-tip={on ? 'Stop playback' : 'Step through phases'}
        data-key={brief.value ? 'Space' : undefined}
        aria-label={on ? 'Pause' : 'Play the phases'}
        onClick={() => play()}
      >
        <Icon name={on ? 'pause' : 'play'} size={15} />
        <span>{on ? 'Pause' : 'Play'}</span>
      </button>
    </div>
  );
}

function Caption(): JSX.Element | null {
  if (!brief.value) return null;
  const doc = board.value;
  const index = currentPhaseIndex();
  const phase = doc.phases[index];
  if (!phase) return null;
  return (
    <div class="t-cap" key={phase.id} aria-live="polite">
      <small>
        Phase {index} of {doc.phases.length - 1}
      </small>
      <b>{phase.name}</b>
      {phase.note && <p>{phase.note}</p>}
    </div>
  );
}

function PhaseDialog({ id, close }: { id: string; close: () => void }): JSX.Element | null {
  const doc = board.value;
  const phase = findPhase(doc, id);
  const [name, setName] = useState(phase?.name ?? '');
  const [note, setNote] = useState(phase?.note ?? '');
  if (!phase) return null;
  const index = phaseIndex(doc, id);
  const save = (): void => {
    edit((b) => updatePhase(b, id, { name: name.trim() || phase.name, note: note.trim() }));
    close();
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <DialogHeader title={`Phase ${index}`} close={close} />
      <div class="k-db">
        <label class="k-f">
          <span>Name</span>
          <input
            class="k-in"
            data-autofocus
            value={name}
            maxLength={60}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </label>
        <label class="k-f">
          <span>What happens (shown in the brief)</span>
          <textarea
            class="k-in"
            rows={4}
            maxLength={400}
            value={note}
            onInput={(e) => setNote(e.currentTarget.value)}
          />
        </label>
        {doc.phases.length > 1 && (
          <div class="k-row">
            <button
              type="button"
              class="k-btn"
              disabled={index <= 0}
              onClick={() => edit((b) => reorderPhase(b, id, index - 1))}
            >
              <Icon name="prev" size={16} />
              Move earlier
            </button>
            <button
              type="button"
              class="k-btn"
              disabled={index >= doc.phases.length - 1}
              onClick={() => edit((b) => reorderPhase(b, id, index + 1))}
            >
              Move later
              <Icon name="next" size={16} />
            </button>
          </div>
        )}
      </div>
      <div class="k-df">
        {doc.phases.length > 1 && (
          <button
            type="button"
            class="k-btn"
            onClick={() => {
              close();
              if (edit((b) => deletePhase(b, id)))
                toast('Phase deleted', 'Undo', () => void undoEdit());
            }}
          >
            <Icon name="bin" />
            Delete phase
          </button>
        )}
        <span class="k-push" />
        <button type="button" class="k-btn" onClick={close}>
          Cancel
        </button>
        <button type="submit" class="k-btn primary">
          Save
        </button>
      </div>
    </form>
  );
}

registerDialog<string>({
  id: 'phase',
  title: 'Phase',
  render: (id, close) => <PhaseDialog id={id} close={close} />,
});

registerSidebarSection({
  id: 'phases',
  title: 'Phases',
  icon: 'phases',
  order: 20,
  Body: PhaseList,
  Action: AddPhase,
});
registerBoardWidget({ id: 'phase-bar', order: 10, Component: PhaseBar });
registerBoardWidget({ id: 'brief-caption', order: 20, Component: Caption });

registerCommand({
  id: 'phase.next',
  title: 'Next phase',
  group: 'Phases',
  icon: 'next',
  shortcut: ['ArrowRight', ']'],
  run: () => stepPhase(1),
});

registerCommand({
  id: 'phase.previous',
  title: 'Previous phase',
  group: 'Phases',
  icon: 'prev',
  shortcut: ['ArrowLeft', '['],
  run: () => stepPhase(-1),
});

registerCommand({
  id: 'phase.play',
  title: 'Play or pause the phases',
  group: 'Phases',
  icon: 'play',
  run: () => play(),
});

registerCommand({
  id: 'phase.play-key',
  title: 'Play or pause',
  group: 'Phases',
  shortcut: 'Space',
  palette: false,
  when: () => brief.value,
  run: () => play(),
});

registerCommand({
  id: 'phase.add',
  title: 'Add a phase after this one',
  group: 'Phases',
  icon: 'plus',
  when: canEdit,
  run() {
    const id = newId('p');
    if (!edit((b) => addPhase(b, { id, after: phaseId.value }))) return;
    goPhase(id, false);
    showDialog('phase', id);
  },
});

registerCommand({
  id: 'phase.edit',
  title: 'Edit this phase',
  group: 'Phases',
  icon: 'edit',
  when: canEdit,
  run: () => void showDialog('phase', phaseId.value),
});
