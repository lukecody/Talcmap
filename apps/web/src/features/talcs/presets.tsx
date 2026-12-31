import type { JSX } from 'preact';
import type { Preset } from './sets.js';
import { removalPlan, sets, presets, presetBoard, activePresets, togglePreset } from './sets.js';
import { committedBoard, edit, undoEdit } from '../../state/board.js';
import { setting, setSetting } from '../../state/settings.js';
import { DialogHeader, openDialog, Icon, MenuLabel, openMenu, toast } from '../../ui/index.js';

const choice = setting<string>('layout.talcs');
function selectedPreset() {
  return sets.find((s) => s.name === choice.value) ?? sets[0]!;
}
export function newPresetBoard(options: Parameters<typeof presetBoard>[1] = {}) {
  return presetBoard(selectedPreset(), options);
}

export function PresetPicker(): JSX.Element {
  return (
    <label class="k-f">
      <span>Default talcs for new boards</span>
      <select
        class="k-in"
        value={choice.value || 'Standard'}
        onChange={(e) => setSetting('layout.talcs', e.currentTarget.value)}
      >
        {sets.map((s) => (
          <option key={s.name}>{s.name}</option>
        ))}
      </select>
      <small class="k-note">{selectedPreset().talcs.join(' · ')}</small>
    </label>
  );
}

function toggle(s: Preset) {
  const b = committedBoard.peek();
  const plan = removalPlan(b, s);
  if (!plan?.edited.length) {
    edit((doc) => togglePreset(doc, s));
    return;
  }
  const title = 'Remove ' + s.name + '?';
  const talcs = plan.removed.length;
  const marks = plan.marks;
  openDialog(
    (close) => (
      <>
        <DialogHeader title={title} close={close} />
        <div class="k-db t-preset-confirm">
          <p>
            This will delete {talcs} {talcs === 1 ? 'talc' : 'talcs'}
            {marks > 0 && ' and ' + marks + (marks === 1 ? ' mark' : ' marks')} from this board.
          </p>
          <div>
            <b>Edited talcs</b>
            <p>{plan.edited.map((t) => t.name).join(', ')}</p>
          </div>
        </div>
        <div class="k-df">
          <button type="button" data-autofocus class="k-btn" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            class="k-btn t-remove-preset"
            onClick={() => {
              close();
              const live = committedBoard.peek();
              if (
                live.id !== b.id ||
                live.talcs !== b.talcs ||
                live.items !== b.items ||
                live.ext !== b.ext
              ) {
                toast('Board changed. Check the preset again.');
                return;
              }
              if (edit((doc) => togglePreset(doc, s, true)))
                toast(s.name + ' removed', 'Undo', () => void undoEdit());
            }}
          >
            Remove preset
          </button>
        </div>
      </>
    ),
    { label: title },
  );
}

function PresetSwitches(): JSX.Element {
  const active = activePresets(committedBoard.value);
  return (
    <div class="t-preset-list">
      <MenuLabel>Talc presets</MenuLabel>
      {presets.map((s) => (
        <button
          key={s.name}
          type="button"
          role="menuitemcheckbox"
          class="k-mi t-preset"
          aria-checked={active.has(s.name)}
          title={s.talcs.join(' · ')}
          onClick={() => toggle(s)}
        >
          {s.name}
          <span aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

export function TalcPresets(): JSX.Element {
  return (
    <button
      type="button"
      class="t-presets"
      aria-label="Talc presets"
      aria-haspopup="menu"
      data-tip="Add or remove layer sets"
      onClick={(e) =>
        openMenu(e.currentTarget, () => <PresetSwitches />, { label: 'Talc presets' })
      }
    >
      Presets <Icon name="chev" size={12} />
    </button>
  );
}
