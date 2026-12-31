// The board itself: its name, subtitle and marking; the menu under the Talcmap name; settings.

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { updateBoard } from '@talcmap/core';
import { command, registerCommand, runCommand } from '../../app/commands.js';
import { goHome, newBoard, openBoardFile } from '../../app/session.js';
import { registerDialog, registerMenuEntry, showDialog } from '../../app/slots.js';
import { basemap } from '../../map/view.js';
import { board, edit } from '../../state/board.js';
import { setSetting, setting, settings } from '../../state/settings.js';
import { canEdit, screen } from '../../state/ui.js';
import { DialogHeader, Seg } from '../../ui/index.js';
import './settings.css';

const MARKING_COLOURS = [
  { value: '#c8372d', label: 'Red', swatch: '#c8372d' },
  { value: '#101012', label: 'Black', swatch: '#101012' },
  { value: '#2f62d9', label: 'Blue', swatch: '#2f62d9' },
  { value: '#2f9e83', label: 'Green', swatch: '#2f9e83' },
];

function DetailsDialog({ close }: { close: () => void }): JSX.Element {
  const doc = board.value;
  const [title, setTitle] = useState(doc.title);
  const [sub, setSub] = useState(doc.sub);
  const [marking, setMarking] = useState(doc.marking?.text ?? '');
  const [colour, setColour] = useState(doc.marking?.colour ?? MARKING_COLOURS[0]!.value);
  const save = (): void => {
    const text = marking.trim();
    edit((b) => {
      const next = updateBoard(b, { title: title.trim() || b.title, sub: sub.trim() });
      if (text) return { ...next, marking: { text, colour } };
      if (!next.marking) return next;
      const { marking: _marking, ...rest } = next;
      return rest;
    });
    document.title = `${title.trim() || doc.title} · Talcmap`;
    close();
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <DialogHeader title="Board" close={close} />
      <div class="k-db">
        <label class="k-f">
          <span>Name</span>
          <input
            class="k-in"
            data-autofocus
            value={title}
            maxLength={60}
            onInput={(e) => setTitle(e.currentTarget.value)}
          />
        </label>
        <label class="k-f">
          <span>Subtitle</span>
          <input
            class="k-in"
            value={sub}
            maxLength={80}
            onInput={(e) => setSub(e.currentTarget.value)}
          />
        </label>
        {command('board.change-map') && (
          <div class="k-f">
            <span class="k-flab">Map</span>
            <div class="t-maprow">
              <span>{basemap.value?.name ?? ''}</span>
              <button
                type="button"
                class="k-btn"
                onClick={() => {
                  close();
                  runCommand('board.change-map');
                }}
              >
                Change…
              </button>
            </div>
          </div>
        )}
        <label class="k-f">
          <span>Marking (a banner on the board and every export)</span>
          <input
            class="k-in"
            value={marking}
            maxLength={40}
            placeholder="e.g. EXERCISE"
            style={{ textTransform: 'uppercase' }}
            onInput={(e) => setMarking(e.currentTarget.value.toUpperCase())}
          />
        </label>
        {marking.trim() && (
          <div class="k-f">
            <span class="k-flab">Banner colour</span>
            <Seg
              label="Banner colour"
              options={MARKING_COLOURS}
              value={colour}
              onChange={setColour}
            />
          </div>
        )}
      </div>
      <div class="k-df">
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

function SettingsDialog({ close }: { close: () => void }): JSX.Element {
  const credits = screen.value === 'editor' ? basemap.value?.attribution : '';
  return (
    <>
      <DialogHeader title="Settings" close={close} />
      <div class="k-db t-settings">
        {credits && (
          <section class="k-f" aria-label="Map credits">
            <span class="k-flab">Map credits</span>
            <p>{credits}</p>
            {credits.includes('OpenStreetMap') && (
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                OpenStreetMap data licence
              </a>
            )}
            {credits.includes('Mapterhorn') && (
              <a href="https://mapterhorn.com/attribution/" target="_blank" rel="noreferrer">
                Mapterhorn terrain sources
              </a>
            )}
          </section>
        )}
        {settings().map((def) => {
          if (def.ui.kind === 'range' && def.ui.when && !setting<boolean>(def.ui.when).value)
            return null;
          const value = setting(def.key).value;
          return (
            <div class={def.ui.kind === 'toggle' ? 'k-f t-switch-row' : 'k-f'} key={def.key}>
              <span class="k-flab">{def.label}</span>
              {def.ui.kind === 'toggle' ? (
                <button
                  type="button"
                  class="t-switch"
                  aria-label={def.label}
                  aria-describedby={def.description ? 'note-' + def.key : undefined}
                  aria-pressed={value === true}
                  onClick={() => setSetting(def.key, value !== true)}
                >
                  {value === true ? 'On' : 'Off'}
                </button>
              ) : def.ui.kind === 'range' ? (
                <div class="t-setting-range">
                  <input
                    type="range"
                    min={def.ui.min}
                    max={def.ui.max}
                    step={def.ui.step}
                    aria-label={def.label}
                    aria-valuetext={String(value) + def.ui.unit}
                    value={Number(value)}
                    onInput={(e) => (setting(def.key).value = e.currentTarget.valueAsNumber)}
                    onChange={(e) => setSetting(def.key, e.currentTarget.valueAsNumber)}
                  />
                  <span>{String(value) + def.ui.unit}</span>
                </div>
              ) : def.ui.kind === 'text' ? (
                <input
                  class="k-in"
                  aria-label={def.label}
                  value={String(value)}
                  placeholder={def.ui.placeholder ?? String(def.default)}
                  spellcheck={false}
                  autocomplete="off"
                  onChange={(e) => setSetting(def.key, e.currentTarget.value.trim() || def.default)}
                />
              ) : (
                <Seg
                  label={def.label}
                  options={def.ui.options.map((o) => ({ value: String(o.value), label: o.label }))}
                  value={String(value)}
                  onChange={(next) => {
                    const option =
                      def.ui.kind === 'choice'
                        ? def.ui.options.find((o) => String(o.value) === next)
                        : undefined;
                    if (option) setSetting(def.key, option.value);
                  }}
                />
              )}
              {def.description && (
                <span class="k-note" id={'note-' + def.key}>
                  {def.description}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

registerDialog({
  id: 'board-details',
  title: 'Board',
  render: (_p, close) => <DetailsDialog close={close} />,
});
registerDialog({
  id: 'settings',
  title: 'Settings',
  render: (_p, close) => <SettingsDialog close={close} />,
});

const inEditor = (): boolean => screen.value === 'editor';

registerCommand({
  id: 'board.details',
  title: 'Board name and details',
  group: 'Board',
  icon: 'edit',
  when: () => inEditor() && canEdit(),
  run: () => void showDialog('board-details'),
});

registerCommand({
  id: 'board.home',
  title: 'All boards',
  group: 'Board',
  icon: 'grid',
  when: inEditor,
  run: goHome,
});

registerCommand({
  id: 'board.new',
  title: 'New board',
  group: 'Board',
  icon: 'plus',
  run: newBoard,
});

registerCommand({
  id: 'board.open-file',
  title: 'Open a board file…',
  group: 'Board',
  icon: 'upload',
  shortcut: 'Mod+O',
  run: openBoardFile,
});

registerCommand({
  id: 'app.settings',
  title: 'Settings',
  group: 'App',
  icon: 'settings',
  run: () => void showDialog('settings'),
});

registerMenuEntry({ menu: 'board', command: 'board.home', order: 10, group: 'boards' });
registerMenuEntry({ menu: 'board', command: 'board.new', order: 20, group: 'boards' });
registerMenuEntry({ menu: 'board', command: 'board.open-file', order: 30, group: 'boards' });
registerMenuEntry({ menu: 'board', command: 'board.details', order: 40, group: 'board' });
registerMenuEntry({ menu: 'board', command: 'export.open', order: 50, group: 'board' });
registerMenuEntry({ menu: 'board', command: 'app.palette', order: 60, group: 'app' });
registerMenuEntry({ menu: 'board', command: 'app.settings', order: 70, group: 'app' });
