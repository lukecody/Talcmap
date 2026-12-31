import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { registerCommand } from '../../app/commands.js';
import { addAndShow, flushAutosave } from '../../app/session.js';
import { registerDialog, registerMenuEntry, showDialog } from '../../app/slots.js';
import { board } from '../../state/board.js';
import { explainSymbol, symbolSvg } from '../../state/symbols.js';
import { canEdit, saveState, screen } from '../../state/ui.js';
import { DialogHeader, Icon, Markup, toast } from '../../ui/index.js';
import { examples, studySet } from './examples.js';
import { Planner } from './Planner.js';
import type { PlanPage } from './Planner.js';
import './planning.css';

function Examples({ close }: { close: () => void }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const open = async (make: (typeof examples)[number]['make']) => {
    setBusy(true);
    try {
      if (screen.peek() === 'editor') {
        await flushAutosave();
        if (saveState.peek() === 'failed') {
          toast('Save a copy of the current board before opening an example');
          setBusy(false);
          return;
        }
      }
      await addAndShow(make());
    } catch {
      setBusy(false);
      toast('Could not save the example on this device');
    }
  };
  return (
    <>
      <DialogHeader title="Example boards" close={close} />
      <div class="k-db">
        <p class="k-note">Open a fresh copy on the Training Area. Each example works offline.</p>
        <div class="t-opts">
          {examples.map((e) => (
            <button
              type="button"
              class="t-opt"
              key={e.title}
              disabled={busy}
              onClick={() => void open(e.make)}
            >
              <span class="t-oic">
                <Icon name={e.icon} size={20} />
              </span>
              <span>
                <b>{e.title}</b>
                <small>{e.detail}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function Learn({ close }: { close: () => void }): JSX.Element {
  const [{ codes, sample }] = useState(() => studySet(board.peek()));
  const [round, start] = useState(codes);
  const [at, move] = useState(0);
  const [revealed, show] = useState(false);
  const [misses, collect] = useState<string[]>([]);
  const code = round[at];
  const next = (again: boolean) => {
    if (again && code) collect([...misses, code]);
    move(at + 1);
    show(false);
  };
  const answer = code ? explainSymbol({ sidc: code }) : null;
  return (
    <>
      <DialogHeader title="Learn mode" close={close} />
      <div class="k-db pl-body" aria-live="polite">
        {code && answer ? (
          <>
            <p class="k-note">
              {sample ? 'Practice symbols' : 'Visible talcs'} · {at + 1} of {round.length}
            </p>
            <div class="pl-symbol">
              <Markup svg={symbolSvg(code, 118)} />
            </div>
            {!revealed ? (
              <p>What do the frame, icon and marks tell you?</p>
            ) : (
              <>
                <strong>{answer.title}</strong>
                {answer.does && <p class="k-note">{answer.does}</p>}
                <dl class="pl-parts">
                  {answer.parts.map((p) => (
                    <>
                      <dt>{p.key}</dt>
                      <dd>
                        {p.value}
                        <small>{p.meaning}</small>
                      </dd>
                    </>
                  ))}
                </dl>
                <code>{code}</code>
              </>
            )}
          </>
        ) : (
          <strong>
            {round.length - misses.length} of {round.length} recognised
          </strong>
        )}
      </div>
      <div class="k-df">
        {!code ? (
          <button
            type="button"
            class="k-btn primary"
            onClick={() => {
              start(misses.length ? misses : codes);
              collect([]);
              move(0);
            }}
          >
            {misses.length ? 'Review missed symbols' : 'Practise again'}
          </button>
        ) : !revealed ? (
          <button type="button" class="k-btn primary" onClick={() => show(true)}>
            Show answer
          </button>
        ) : (
          <>
            <button type="button" class="k-btn" onClick={() => next(true)}>
              Review later
            </button>
            <button type="button" class="k-btn primary" onClick={() => next(false)}>
              I knew it
            </button>
          </>
        )}
      </div>
    </>
  );
}

registerDialog<PlanPage>({
  id: 'planning',
  title: 'Planning',
  wide: true,
  render: (page, close) => <Planner page={page} close={close} />,
});
registerDialog({
  id: 'examples',
  title: 'Example boards',
  render: (_, close) => <Examples close={close} />,
});
registerDialog({ id: 'learn', title: 'Learn mode', render: (_, close) => <Learn close={close} /> });

const editing = () => screen.value === 'editor' && canEdit();
for (const [page, title] of [
  ['orbat', 'ORBAT · Order of battle'],
  ['sync', 'Sync matrix · H-hour'],
  ['route', 'Route card'],
] as const) {
  registerCommand({
    id: 'planning.' + page,
    title,
    group: 'Planning',
    icon: page === 'route' ? 'line' : 'grid',
    when: editing,
    run: () => void showDialog('planning', page),
  });
}
registerCommand({
  id: 'planning.open',
  title: 'Planning',
  group: 'Board',
  icon: 'grid',
  when: editing,
  run: () => void showDialog('planning', 'orbat'),
});
registerCommand({
  id: 'planning.examples',
  title: 'Example boards',
  group: 'Board',
  icon: 'layers',
  when: () => canEdit(),
  run: () => void showDialog('examples'),
});
registerCommand({
  id: 'planning.learn',
  title: 'Learn mode',
  group: 'View',
  icon: 'unit',
  when: editing,
  run: () => void showDialog('learn'),
});
registerMenuEntry({ menu: 'board', command: 'planning.open', order: 45, group: 'board' });
registerMenuEntry({ menu: 'board', command: 'planning.learn', order: 46, group: 'board' });
registerMenuEntry({ menu: 'board', command: 'planning.examples', order: 35, group: 'boards' });
