import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
  formatBearing,
  formatDistance,
  graphicLabel,
  updateBoard,
  updatePhase,
} from '@talcmap/core';
import { copyWithFallback } from '../../app/copy.js';
import { coordinateFormatter } from '../../map/formatters.js';
import { basemap } from '../../map/view.js';
import { board, edit } from '../../state/board.js';
import { setting } from '../../state/settings.js';
import { selectedId } from '../../state/ui.js';
import { symbolTitle, symbolSvg } from '../../state/symbols.js';
import { DialogHeader, Icon, Markup, Seg } from '../../ui/index.js';
import {
  addFormation,
  assign,
  matrix,
  orderOfBattle,
  obsoleteTasks,
  taskText,
  parentsFor,
  phaseTime,
  planRows,
  removeFormation,
  renameFormation,
  routeCard,
  routeLines,
  setTask,
  utcMinute,
} from './model.js';
import type { PlanRow } from './model.js';

const pages = [
  { value: 'orbat', label: 'ORBAT' },
  { value: 'sync', label: 'Sync matrix' },
  { value: 'route', label: 'Route card' },
] as const;
export type PlanPage = (typeof pages)[number]['value'];

function Tree(): JSX.Element {
  const doc = board.value;
  const rows = planRows(doc, symbolTitle);
  const [name, setName] = useState('');
  const [active, setActive] = useState('');
  const [confirm, setConfirm] = useState('');
  const sync = matrix(doc);
  if (!orderOfBattle(doc))
    return (
      <p class="k-note">
        This board uses a different order of battle format. Its data is preserved.
      </p>
    );
  return (
    <>
      <p class="k-note">
        Order of battle · Choose a unit or formation to change who it reports to. This leaves the
        labels on the map alone.
      </p>
      <form
        class="pl-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) {
            edit((b) => addFormation(b, name));
            setName('');
          }
        }}
      >
        <input
          class="k-in"
          aria-label="Formation name"
          maxLength={70}
          placeholder="Formation name"
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button class="k-btn" disabled={!name.trim()}>
          <Icon name="plus" />
          Add formation
        </button>
      </form>
      {rows.length ? (
        <div class="pl-tree">
          {rows.map((row) => (
            <div key={row.id} class="pl-branch">
              <button
                class="k-li"
                type="button"
                style={{ paddingLeft: 12 + Math.min(row.depth, 6) * 14 }}
                aria-expanded={active === row.id}
                onClick={() => {
                  setActive(active === row.id ? '' : row.id);
                  setConfirm('');
                }}
              >
                {row.depth > 0 && (
                  <span class="k-mut" aria-hidden="true">
                    ↳
                  </span>
                )}
                {row.unit ? (
                  <Markup svg={symbolSvg(row.unit.sidc, 32)} />
                ) : (
                  <Icon name="layers" size={24} />
                )}
                <div>
                  <b>{row.name || 'Unnamed formation'}</b>
                  <small>{row.unit ? symbolTitle(row.unit.sidc) : 'Formation'}</small>
                </div>
                <Icon name={active === row.id ? 'up' : 'chev'} />
              </button>
              {active === row.id && (
                <div class="pl-editor">
                  {!row.unit && (
                    <label class="k-f">
                      <span>Formation</span>
                      <input
                        class="k-in"
                        value={row.name}
                        maxLength={70}
                        onInput={(e) =>
                          edit((b) => renameFormation(b, row.id, e.currentTarget.value), {
                            key: 'name:' + row.id,
                          })
                        }
                      />
                    </label>
                  )}
                  <label class="k-f">
                    <span>Reports to</span>
                    <select
                      class="k-in"
                      value={row.parent}
                      onChange={(e) => edit((b) => assign(b, row.id, e.currentTarget.value))}
                    >
                      <option value="">Top level</option>
                      {parentsFor(rows, row).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name || 'Unnamed formation'}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!row.unit && sync && (
                    <div class="k-acts">
                      {confirm === row.id ? (
                        <>
                          <p class="k-note">
                            Remove this formation and its tasks? Its members move up one level.
                          </p>
                          <button type="button" class="k-btn" onClick={() => setConfirm('')}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            class="k-btn primary"
                            onClick={() => {
                              edit((b) => removeFormation(b, row.id));
                              setActive('');
                            }}
                          >
                            Remove formation
                          </button>
                        </>
                      ) : (
                        <button type="button" class="k-btn" onClick={() => setConfirm(row.id)}>
                          <Icon name="bin" />
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p class="k-note">Units appear here as you add them to the map.</p>
      )}
    </>
  );
}

function RowName({ row }: { row: PlanRow }): JSX.Element {
  return (
    <span class="pl-name">
      {row.unit && <Markup svg={symbolSvg(row.unit.sidc, 28)} />}
      {row.name || 'Unnamed formation'}
    </span>
  );
}

// TSV with one row per line, safe to paste into a spreadsheet.
function copy(rows: string[][], message: string): void {
  const lines = rows.map((row) =>
    row
      .map((cell) => {
        const value = cell.replace(/[\t\n\r]+/g, ' ');
        return /^\s*[=+@-]/.test(value) ? "'" + value : value;
      })
      .join('\t'),
  );
  void copyWithFallback(lines.join('\n'), message);
}

function Matrix(): JSX.Element {
  const doc = board.value;
  const rows = planRows(doc, symbolTitle);
  const sync = matrix(doc);
  if (!sync)
    return <p class="k-note">This board uses a different matrix format. Its data is preserved.</p>;
  const obsolete = obsoleteTasks(doc, rows);
  const schedule = doc.phases.map((p) => phaseTime(doc.hHour, p.offsetMin));
  const copyMatrix = () =>
    copy(
      [
        ['Unit or formation', ...doc.phases.map((p) => p.name)],
        ['Start', ...schedule],
        ['Brief', ...doc.phases.map((p) => p.note)],
        ...rows.map((row) => [row.name, ...doc.phases.map((p) => taskText(sync, row.id, p.id))]),
      ],
      'Sync matrix copied',
    );
  return (
    <>
      <div class="pl-fields">
        <label class="k-f">
          <span>H-hour · UTC</span>
          <input
            type="datetime-local"
            max="9999-12-31T23:59"
            class="k-in"
            value={utcMinute(doc.hHour)}
            onChange={(e) => {
              const value = e.currentTarget.value;
              if (
                !e.currentTarget.validity.valid ||
                (value && !Number.isFinite(Date.parse(value + 'Z')))
              )
                return;
              edit((b) =>
                updateBoard(b, { hHour: value ? new Date(value + 'Z').toISOString() : undefined }),
              );
            }}
          />
        </label>
        <button type="button" class="k-btn" onClick={copyMatrix}>
          <Icon name="copy" />
          Copy matrix
        </button>
      </div>
      <p class="k-note">
        Set starts in minutes from H-hour. Use negative numbers for earlier phases. The brief row
        also updates the phase captions.
      </p>
      <div class="pl-scroll" role="region" aria-label="Phase tasks" tabIndex={0}>
        <table class="pl-table">
          <thead>
            <tr>
              <th scope="col">Start · min</th>
              {doc.phases.map((p, i) => (
                <th scope="col" key={p.id}>
                  <label class="k-f">
                    {p.name}
                    <input
                      type="number"
                      class="k-in"
                      aria-label={p.name + ' offset in minutes'}
                      value={p.offsetMin ?? ''}
                      placeholder="—"
                      onChange={(e) => {
                        const field = e.currentTarget;
                        if (field.validity.valid)
                          edit((b) =>
                            updatePhase(b, p.id, {
                              offsetMin: field.value === '' ? undefined : field.valueAsNumber,
                            }),
                          );
                        else field.value = String(p.offsetMin ?? '');
                      }}
                    />
                  </label>
                  <small>{schedule[i]}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Brief</th>
              {doc.phases.map((p) => (
                <td key={p.id}>
                  <textarea
                    class="k-in"
                    aria-label={'Brief for ' + p.name}
                    value={p.note}
                    onInput={(e) =>
                      edit((b) => updatePhase(b, p.id, { note: e.currentTarget.value }), {
                        key: 'note:' + p.id,
                      })
                    }
                  />
                </td>
              ))}
            </tr>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  <RowName row={row} />
                </th>
                {doc.phases.map((p) => (
                  <td key={p.id}>
                    <textarea
                      class="k-in"
                      aria-label={row.name + ' · ' + p.name}
                      value={taskText(sync, row.id, p.id)}
                      placeholder="Task"
                      onInput={(e) =>
                        edit((b) => setTask(b, row.id, p.id, e.currentTarget.value), {
                          key: 'task:' + row.id + ':' + p.id,
                        })
                      }
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {obsolete.count > 0 && (
        <div class="k-warn">
          <span>
            {obsolete.count} task entries from deleted rows or phases remain in this file.
          </span>
          <button
            type="button"
            class="k-btn"
            onClick={() => edit((b) => obsoleteTasks(b, rows).clean)}
          >
            Clear old entries
          </button>
        </div>
      )}
      {!rows.length && (
        <p class="k-note">Add a formation in ORBAT or a unit on the map to create a task row.</p>
      )}
    </>
  );
}

function Route(): JSX.Element {
  const doc = board.value;
  const lines = routeLines(doc);
  const [choice, setChoice] = useState(selectedId.peek() ?? '');
  const [speed, setSpeed] = useState('4');
  const [reverse, setReverse] = useState(false);
  const [departure, setDeparture] = useState('');
  const starts = doc.phases.filter((p) => p.offsetMin !== undefined);
  const offset = starts.find((p) => p.id === departure)?.offsetMin;
  const line = lines.find((l) => l.id === choice) ?? lines[0];
  if (!line)
    return (
      <p class="k-note">
        Draw a line with two or more points on the map, then return here. Each point becomes a
        waypoint.
      </p>
    );
  const formatter = coordinateFormatter(
    basemap.value?.formatter === 'latlon'
      ? setting<string>('map.coordinates').value
      : basemap.value?.formatter,
  );
  const card = routeCard(reverse ? [...line.pts].reverse() : line.pts, Number(speed));
  const end = card.at(-1);
  const headers = [
    'Point',
    formatter.prefix,
    'True bearing',
    'Leg',
    'Total',
    'Elapsed',
    ...(offset === undefined ? [] : ['Arrival']),
  ];
  const rows = card.map(({ at, bearing, metres, total, minutes }, i) => [
    i === 0 ? 'Start' : String(i),
    formatter.format(at),
    bearing === null ? '—' : formatBearing(bearing),
    formatDistance(metres),
    formatDistance(total),
    minutes.toFixed(1) + ' min',
    ...(offset === undefined ? [] : [phaseTime(doc.hHour, offset + Math.round(minutes))]),
  ]);
  return (
    <>
      <div class="pl-fields">
        <label class="k-f">
          <span>Line</span>
          <select class="k-in" value={line.id} onChange={(e) => setChoice(e.currentTarget.value)}>
            {lines.map((l, i) => (
              <option key={l.id} value={l.id}>
                {i + 1} · {graphicLabel(l) || l.type}
              </option>
            ))}
          </select>
        </label>
        <label class="k-f">
          <span>Speed · km/h</span>
          <input
            type="number"
            class="k-in"
            min="0.1"
            step="any"
            value={speed}
            onInput={(e) => setSpeed(e.currentTarget.value)}
          />
        </label>
        {starts.length > 0 && (
          <label class="k-f">
            <span>Start at</span>
            <select
              class="k-in"
              value={departure}
              onChange={(e) => setDeparture(e.currentTarget.value)}
            >
              <option value="">Elapsed time only</option>
              {starts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          class="k-btn"
          aria-pressed={reverse}
          onClick={() => setReverse(!reverse)}
        >
          Reverse
        </button>
      </div>
      {end ? (
        <>
          <div class="pl-fields">
            <strong>
              {formatDistance(end.total)} · {end.minutes.toFixed(1)} min
            </strong>
            <button
              class="k-btn"
              type="button"
              onClick={() =>
                copy(
                  [
                    [
                      doc.title,
                      graphicLabel(line) || line.type,
                      speed + ' km/h',
                      reverse ? 'Reverse' : 'Forward',
                    ],
                    headers,
                    ...rows,
                  ],
                  'Route card copied',
                )
              }
            >
              <Icon name="copy" />
              Copy route card
            </button>
          </div>
          <div class="pl-scroll" role="region" aria-label="Route legs" tabIndex={0}>
            <table class="pl-table pl-card">
              <thead>
                <tr>
                  {headers.map((s) => (
                    <th scope="col" key={s}>
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((s, j) =>
                      j === 0 ? (
                        <th key={j} scope="row">
                          {s}
                        </th>
                      ) : (
                        <td key={j}>{s}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="k-note">
            Each bearing starts at the previous point and uses true north. Times assume straight
            legs at constant speed, with no allowance for terrain or stops.
          </p>
        </>
      ) : (
        <p class="k-note">Enter a speed of at least 0.1 km/h.</p>
      )}
    </>
  );
}

/** Planning tools share a dialog so a new formation is one tap away from its tasks. */
export function Planner({ page, close }: { page: PlanPage; close: () => void }): JSX.Element {
  const [view, setView] = useState(page);
  return (
    <>
      <DialogHeader title="Planning" close={close} />
      <div class="k-db pl-body">
        <Seg label="Planning tool" options={pages} value={view} onChange={setView} />
        {view === 'orbat' ? <Tree /> : view === 'sync' ? <Matrix /> : <Route />}
      </div>
    </>
  );
}
