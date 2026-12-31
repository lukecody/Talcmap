// The symbol browser: every point symbol of APP-6 and MIL-STD-2525, searchable, by symbol set,
// with the ones used most first, the ones starred and the ones used lately. Picking one either
// starts placing it or hands it back to whoever opened the dialog (the inspector, the builder).

import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Affiliation, SymbolChoice, SymbolEntity, SymbolTable } from '@talcmap/core';
import {
  AFFILIATIONS,
  BLANK_SIDC,
  SYMBOL_SETS,
  commonSymbols,
  inStandard,
  isDrawn,
  makeSidc,
  rowName,
  searchSymbols,
  setSidcAffiliation,
  setSidcSymbol,
  sidcAffiliation,
  splitSidc,
  toNumberSidc,
} from '@talcmap/core';
import { registerCommand } from '../../app/commands.js';
import { registerDialog, showDialog } from '../../app/slots.js';
import { symbolSvg, symbolTitle } from '../../state/symbols.js';
import { canEdit } from '../../state/ui.js';
import { DialogHeader, Icon, Markup, Seg, registerIcon } from '../../ui/index.js';
import { placeSymbol, placing } from '../units/placing.js';
import {
  choiceRef,
  favouriteSymbols,
  loadSymbolLists,
  noteRecent,
  recentSymbols,
  refChoice,
  toggleFavourite,
} from '../units/recents.js';
import { ensureSymbolTable, symbolData, symbolStandard } from '../units/symbols.js';
import './picker.css';

registerIcon(
  'star',
  '<path d="m9 2.6 1.95 4.1 4.45.6-3.25 3.1.8 4.4L9 12.65 5.05 14.8l.8-4.4L2.6 7.3l4.45-.6z"/>',
);

/** What the browser dialog is opened with. */
export interface SymbolPickerProps {
  /** The code to start from: its side, status and marks are kept on whatever is picked. */
  sidc?: string;
  /** Called with the picked code. When absent, picking starts placing the symbol on the map. */
  onPick?: (sidc: string) => void;
}

const SIDES = (Object.keys(AFFILIATIONS) as Affiliation[]).map((a) => ({
  value: a,
  label: AFFILIATIONS[a].name,
}));

interface Tile extends SymbolChoice {
  title: string;
  does: string;
}

function tileFor(table: SymbolTable, choice: SymbolChoice, title: string): Tile {
  const m1 = choice.m1 ?? '00';
  const m2 = choice.m2 ?? '00';
  const gloss =
    m1 === '00' && m2 === '00'
      ? table.glossary(choice.set, choice.entity)
      : table.recipe(choice.set, choice.entity, m1, m2);
  return { ...choice, m1, m2, title, does: gloss?.does ?? '' };
}

/** What a remembered symbol is called, without a side: `Field hospital`. */
function plainTitle(choice: SymbolChoice): string {
  const title = symbolTitle(setSidcSymbol(BLANK_SIDC, choice)).replace(/^Friendly /, '');
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function SymbolTile({
  tile,
  base,
  pick,
}: {
  tile: Tile;
  base: string;
  pick: (choice: SymbolChoice) => void;
}): JSX.Element {
  const ref = choiceRef(tile);
  const starred = favouriteSymbols.value.includes(ref);
  return (
    <div class="sp-tile">
      <button
        type="button"
        class="sp-pick"
        title={tile.does || tile.title}
        onClick={() => pick(tile)}
      >
        <Markup svg={symbolSvg(setSidcSymbol(base, tile), 46)} />
        <span>{tile.title}</span>
      </button>
      <button
        type="button"
        class="sp-star"
        aria-pressed={starred}
        aria-label={starred ? `Unstar ${tile.title}` : `Star ${tile.title}`}
        title={starred ? 'Starred' : 'Star it'}
        onClick={() => toggleFavourite(ref)}
      >
        <Icon name="star" size={15} />
      </button>
    </div>
  );
}

function Tiles({
  heading,
  tiles,
  base,
  pick,
}: {
  heading: string;
  tiles: Tile[];
  base: string;
  pick: (choice: SymbolChoice) => void;
}): JSX.Element | null {
  if (!tiles.length) return null;
  return (
    <section class="sp-sec" aria-label={heading}>
      <h4>{heading}</h4>
      <div class="sp-grid">
        {tiles.map((tile) => (
          <SymbolTile key={choiceRef(tile)} tile={tile} base={base} pick={pick} />
        ))}
      </div>
    </section>
  );
}

/** Every entity of a symbol set as an indented list, headings included. */
function SetTree({
  table,
  set,
  base,
  pick,
}: {
  table: SymbolTable;
  set: string;
  base: string;
  pick: (choice: SymbolChoice) => void;
}): JSX.Element {
  const standard = symbolStandard.value;
  const rows = useMemo(() => {
    const all = table.set(set)?.entities ?? [];
    const usable = (row: SymbolEntity): boolean =>
      isDrawn(row, standard) && inStandard(row, standard);
    // Keep a heading only when something under it can be picked.
    return all.filter(
      (row) =>
        usable(row) ||
        all.some(
          (other) =>
            other !== row &&
            usable(other) &&
            other.code.startsWith(row.code.slice(0, row.level === 0 ? 2 : 4)) &&
            other.level > row.level,
        ),
    );
  }, [table, set, standard]);
  return (
    <section class="sp-sec" aria-label="Everything in this set">
      <h4>Everything in this set</h4>
      <div class="sp-tree">
        {rows.map((row) => {
          const name = rowName(row, standard);
          const usable = isDrawn(row, standard) && inStandard(row, standard);
          if (!usable) {
            return (
              <div key={row.code} class={`sp-row sp-head sp-l${row.level}`}>
                <span />
                <b>{name}</b>
              </div>
            );
          }
          const choice = { set, entity: row.code };
          const does = table.glossary(set, row.code)?.does ?? '';
          return (
            <button
              type="button"
              key={row.code}
              class={`sp-row sp-l${row.level}`}
              onClick={() => pick(choice)}
            >
              <Markup svg={symbolSvg(setSidcSymbol(base, choice), 34)} />
              <span>
                <b>{name}</b>
                {does && <small>{does}</small>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function PickerDialog({
  props,
  close,
}: {
  props: SymbolPickerProps;
  close: () => void;
}): JSX.Element {
  const table = symbolData.value;
  const standard = symbolStandard.value;
  const start = toNumberSidc(props.sidc ?? '', { table }) ?? BLANK_SIDC;
  const [side, setSide] = useState<Affiliation>(sidcAffiliation(start) ?? 'F');
  const [query, setQuery] = useState('');
  const [set, setSet] = useState(() => {
    const own = splitSidc(start)?.symbolSet ?? '10';
    return own === '10' || splitSidc(start)?.entity !== '000000' ? own : '10';
  });
  useEffect(() => {
    void ensureSymbolTable();
    void loadSymbolLists();
  }, []);
  // Keep an identity the four sides cannot express (assumed friend, say) unless the side changes.
  const picked = side === sidcAffiliation(start) ? start : setSidcAffiliation(start, side);
  // Thumbnails show the symbol alone, on that side: no size mark, staff or status.
  const base = makeSidc({ identity: splitSidc(picked)?.identity ?? '3' });
  const pick = (choice: SymbolChoice): void => {
    const sidc = setSidcSymbol(picked, choice);
    noteRecent(sidc);
    close();
    if (props.onPick) props.onPick(sidc);
    else placeSymbol(sidc);
  };
  const sets = table
    ? SYMBOL_SETS.filter((s) =>
        table
          .set(s.code)
          ?.entities.some((row) => isDrawn(row, standard) && inStandard(row, standard)),
      )
    : [];
  const hits = table && query.trim() ? searchSymbols(table, query, { standard, limit: 48 }) : null;
  const remembered = (refs: string[]): Tile[] =>
    table
      ? refs
          .map(refChoice)
          .filter((choice): choice is SymbolChoice => choice !== null)
          .filter((choice) => table.entity(choice.set, choice.entity))
          .map((choice) => tileFor(table, choice, plainTitle(choice)))
      : [];
  return (
    <>
      <DialogHeader title="All symbols" close={close} />
      <div class="sp">
        <label class="k-search sp-q">
          <Icon name="search" />
          <input
            data-autofocus
            placeholder="Search, e.g. mortar, field hospital, bridge layer"
            aria-label="Search symbols"
            value={query}
            autocomplete="off"
            spellcheck={false}
            onInput={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
        <div class="sp-bar">
          <Seg label="Side" options={SIDES} value={side} onChange={setSide} />
          <label class="sp-set">
            <span class="k-flab">Symbol set</span>
            <select
              class="k-in"
              aria-label="Symbol set"
              value={set}
              onChange={(event) => {
                setSet(event.currentTarget.value);
                setQuery('');
              }}
            >
              {sets.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div class="sp-body">
          {!table ? (
            <p class="k-note">Loading the symbols…</p>
          ) : hits ? (
            hits.length ? (
              <Tiles
                heading={`${hits.length === 48 ? 'First 48 results' : hits.length === 1 ? '1 result' : `${hits.length} results`}`}
                tiles={hits.map((hit) => tileFor(table, hit, hit.title))}
                base={base}
                pick={pick}
              />
            ) : (
              <p class="k-note">Nothing found. Try another word, or browse a symbol set.</p>
            )
          ) : (
            <>
              <Tiles
                heading="Starred"
                tiles={remembered(favouriteSymbols.value)}
                base={base}
                pick={pick}
              />
              <Tiles
                heading="Recent"
                tiles={remembered(recentSymbols.value)}
                base={base}
                pick={pick}
              />
              <Tiles
                heading="Most used"
                tiles={commonSymbols(table, set, standard).map((hit) =>
                  tileFor(table, hit, hit.title),
                )}
                base={base}
                pick={pick}
              />
              <SetTree table={table} set={set} base={base} pick={pick} />
            </>
          )}
        </div>
      </div>
    </>
  );
}

registerDialog<SymbolPickerProps | undefined>({
  id: 'symbol-picker',
  title: 'All symbols',
  wide: true,
  render: (props, close) => <PickerDialog props={props ?? {}} close={close} />,
});

registerCommand({
  id: 'symbols.browse',
  title: 'All symbols',
  group: 'Tools',
  icon: 'grid',
  when: canEdit,
  run: () => void showDialog('symbol-picker', { sidc: placing.value.sidc }),
});
