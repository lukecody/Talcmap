// The Key: every symbol and control measure on the visible talcs, in plain words.

import type { JSX } from 'preact';
import type { Affiliation, Board, UnitItem } from '@talcmap/core';
import {
  AFFILIATIONS,
  CHINAGRAPH,
  findTalc,
  graphicType,
  isGraphic,
  isInk,
  isUnit,
  readSidc,
} from '@talcmap/core';
import { registerCommand } from '../../app/commands.js';
import { registerDialog, registerHeaderAction, showDialog } from '../../app/slots.js';
import { graphicDef } from '../../overlay/index.js';
import { board } from '../../state/board.js';
import { explainSymbol, symbolSvg } from '../../state/symbols.js';
import { DialogHeader, Icon, Markup } from '../../ui/index.js';

interface KeyRows {
  units: { unit: UnitItem; title: string; does: string; count: number; side: Affiliation }[];
  graphics: { name: string; description: string; icon: string }[];
}

/** What the Key lists for a board: distinct symbols with counts, then the kinds of graphic. */
export function keyRows(doc: Board): KeyRows {
  const units = new Map<string, KeyRows['units'][number]>();
  const graphics = new Map<string, KeyRows['graphics'][number]>();
  for (const item of doc.items) {
    if (!findTalc(doc, typeof item.talc === 'string' ? item.talc : '')?.on) continue;
    if (isUnit(item)) {
      const row = units.get(item.sidc);
      if (row) row.count++;
      else {
        const words = explainSymbol({ sidc: item.sidc });
        units.set(item.sidc, {
          unit: item,
          title: words.title,
          does: words.does,
          count: 1,
          side: readSidc(item.sidc)?.affiliation ?? 'U',
        });
      }
    } else if (isGraphic(item)) {
      const type = graphicType(item.type);
      if (type && !graphics.has(item.type)) {
        graphics.set(item.type, {
          name: type.name,
          description: type.description,
          icon: graphicDef(item.type)?.icon ?? 'line',
        });
      }
    } else if (isInk(item) && !graphics.has('ink')) {
      graphics.set('ink', {
        name: CHINAGRAPH.name,
        description: CHINAGRAPH.description,
        icon: 'pen',
      });
    }
  }
  return {
    units: [...units.values()].sort((a, b) => a.title.localeCompare(b.title)),
    graphics: [...graphics.values()],
  };
}

/** The Key's symbols grouped by side, in the order friendly, enemy, neutral, unknown. */
export function keyGroups(units: KeyRows['units']): { name: string; rows: KeyRows['units'] }[] {
  return (Object.keys(AFFILIATIONS) as Affiliation[])
    .map((a) => ({ name: AFFILIATIONS[a].name, rows: units.filter((row) => row.side === a) }))
    .filter((group) => group.rows.length > 0);
}

function KeyDialog({ close }: { close: () => void }): JSX.Element {
  const rows = keyRows(board.value);
  const empty = !rows.units.length && !rows.graphics.length;
  return (
    <>
      <DialogHeader title="Key" close={close} />
      <div class="k-db">
        <p class="k-note">
          {empty
            ? 'Nothing on the visible talcs yet.'
            : 'Every symbol on the visible talcs, in plain words.'}
        </p>
        {keyGroups(rows.units).map((group) => (
          <>
            <h4 class="t-kh">{group.name}</h4>
            <div class="t-key" role="group" aria-label={group.name}>
              {group.rows.map((row) => (
                <div class="t-krow" key={row.unit.sidc}>
                  <Markup svg={symbolSvg(row.unit.sidc, 46)} class="t-ksym" />
                  <div>
                    <b>{row.title}</b>
                    {row.does && <small>{row.does}</small>}
                  </div>
                  <span class="k-mut">×{row.count}</span>
                </div>
              ))}
            </div>
          </>
        ))}
        {rows.graphics.length > 0 && (
          <>
            <h4 class="t-kh">Control measures</h4>
            <div class="t-key">
              {rows.graphics.map((row) => (
                <div class="t-krow" key={row.name}>
                  <span class="t-kic">
                    <Icon name={row.icon} size={22} />
                  </span>
                  <div>
                    <b>{row.name}</b>
                    <small>{row.description}</small>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

registerDialog({
  id: 'key',
  title: 'Key',
  wide: true,
  render: (_props, close) => <KeyDialog close={close} />,
});

registerCommand({
  id: 'key.open',
  title: 'Key',
  group: 'View',
  icon: 'key',
  shortcut: 'K',
  run: () => void showDialog('key'),
});

registerHeaderAction({ command: 'key.open', icon: 'key', order: 10, compact: 'medium' });
