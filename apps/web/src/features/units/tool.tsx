// The unit tool: choose a symbol by picking, by describing it in words or from the full set,
// then click the map.

import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type { Affiliation, Arm, Echelon } from '@talcmap/core';
import {
  AFFILIATIONS,
  ARMS,
  ECHELONS,
  addUnit,
  findPhase,
  findTalc,
  makeSidc,
  newId,
  roundLonLat,
  setActiveTalc,
  setSidcAffiliation,
  setSidcFlags,
  setSidcPart,
  setSidcSymbol,
  sidcAffiliation,
  sidcFlags,
  sizeName,
  splitSidc,
  symbolSetValue,
} from '@talcmap/core';
import { showDialog } from '../../app/slots.js';
import { board, edit } from '../../state/board.js';
import { symbolSvg, symbolTitle } from '../../state/symbols.js';
import { phaseId, select } from '../../state/ui.js';
import { registerTool, setTool } from '../../tools/registry.js';
import { Icon, Markup, Seg, toast } from '../../ui/index.js';
import { describePlacing, placing, setPlacing } from './placing.js';
import {
  favouriteSymbols,
  loadSymbolLists,
  noteRecent,
  recentSymbols,
  refSidc,
} from './recents.js';
import { ensureSymbolTable, symbolStandard } from './symbols.js';
import './units.css';

const SIDES = (Object.keys(AFFILIATIONS) as Affiliation[]).map((a) => ({
  value: a,
  label: AFFILIATIONS[a].name,
}));

/** Favourites then recent symbols, as codes on the side being placed: a short strip to tap. */
function quickSymbols(base: string): string[] {
  const refs = [...new Set([...favouriteSymbols.value, ...recentSymbols.value])].slice(0, 8);
  return refs.map((ref) => refSidc(ref, base)).filter((sidc): sidc is string => sidc !== null);
}

function BuilderPanel(): JSX.Element {
  const { sidc, text } = placing.value;
  const doc = board.value;
  const standard = symbolStandard.value;
  const fields = splitSidc(sidc);
  const side = sidcAffiliation(sidc) ?? 'F';
  const flags = sidcFlags(sidc);
  const set = symbolSetValue(fields?.symbolSet ?? '');
  const plain = fields?.modifier1 === '00' && fields.modifier2 === '00';
  const phase = findPhase(doc, phaseId.value);
  const quick = quickSymbols(sidc);
  useEffect(() => {
    void loadSymbolLists();
    // Descriptions of anything outside the nine simple arms need the full table.
    void ensureSymbolTable().then(() => {
      if (placing.value.text) describePlacing(placing.value.text);
    });
  }, []);
  return (
    <>
      <div class="k-ph">
        <span class="t-kind">Place a unit</span>
        <span class="k-push" />
        <button
          type="button"
          class="k-mini"
          title="Stop placing (Esc)"
          aria-label="Stop placing"
          onClick={() => setTool('select')}
        >
          <Icon name="x" size={16} />
        </button>
      </div>
      <div class="k-pb">
        <label class="k-search t-desc">
          <Icon name="search" />
          <input
            placeholder="Describe it, e.g. enemy tank platoon"
            aria-label="Describe the unit"
            value={text}
            autocomplete="off"
            spellcheck={false}
            onInput={(event) => describePlacing(event.currentTarget.value)}
          />
        </label>
        <div class="t-top2">
          <div class="k-draw t-draw u-draw">
            <Markup svg={symbolSvg(sidc, 120)} />
          </div>
          <h3 class="t-mt2">{symbolTitle(sidc)}</h3>
        </div>
        <p class="k-note">
          Click the map to place it. It goes on <b>{findTalc(doc, doc.active)?.name ?? ''}</b>
          {doc.phases.length > 1 && phase ? (
            <>
              , from <b>{phase.name}</b>
            </>
          ) : null}
          .
        </p>
        <div class="k-f">
          <span class="k-flab">Side</span>
          <Seg
            label="Side"
            options={SIDES}
            value={side}
            onChange={(a) => setPlacing(setSidcAffiliation(sidc, a))}
          />
        </div>
        <div class="k-f">
          <span class="k-flab">Type</span>
          <div class="t-pal" role="group" aria-label="Type">
            {(Object.keys(ARMS) as Arm[]).map((fn) => (
              <button
                type="button"
                key={fn}
                aria-pressed={
                  plain && fields?.symbolSet === '10' && fields.entity === ARMS[fn].entity
                }
                title={ARMS[fn].does}
                onClick={() =>
                  setPlacing(setSidcSymbol(sidc, { set: '10', entity: ARMS[fn].entity }))
                }
              >
                <Markup
                  svg={symbolSvg(
                    makeSidc({ identity: AFFILIATIONS[side].identity, entity: ARMS[fn].entity }),
                    40,
                  )}
                />
                <span>{ARMS[fn].name}</span>
              </button>
            ))}
          </div>
          <div class="u-more">
            <button
              type="button"
              class="k-btn"
              onClick={() => showDialog('symbol-picker', { sidc })}
            >
              <Icon name="grid" size={16} />
              All symbols
            </button>
            <button
              type="button"
              class="k-btn"
              onClick={() => showDialog('symbol-builder', { sidc })}
            >
              <Icon name="key" size={16} />
              Explain the code
            </button>
          </div>
        </div>
        {quick.length > 0 && (
          <div class="k-f">
            <span class="k-flab">Starred and recent</span>
            <div class="u-quick" role="group" aria-label="Starred and recent">
              {quick.map((code) => (
                <button
                  type="button"
                  key={code}
                  title={symbolTitle(code)}
                  aria-label={symbolTitle(code)}
                  aria-pressed={code === sidc}
                  onClick={() => setPlacing(code)}
                >
                  <Markup svg={symbolSvg(code, 34)} />
                </button>
              ))}
            </div>
          </div>
        )}
        {set?.amplifier === 'echelon' && (
          <div class="k-f">
            <span class="k-flab">Size</span>
            <div class="t-ech" role="group" aria-label="Size">
              {(Object.keys(ECHELONS) as Echelon[]).map((ech) => (
                <button
                  type="button"
                  key={ech}
                  aria-pressed={fields?.amplifier === ECHELONS[ech].amplifier}
                  title={ECHELONS[ech].size}
                  onClick={() =>
                    setPlacing(setSidcPart(sidc, 'amplifier', ECHELONS[ech].amplifier))
                  }
                >
                  <b>{ECHELONS[ech].mark}</b>
                  <span>
                    {sizeName(fields?.entity ?? '', ECHELONS[ech].amplifier, standard) ||
                      ECHELONS[ech].name.toLowerCase()}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div class="k-row">
          {set?.hq && (
            <button
              type="button"
              class="k-btn t-tog"
              aria-pressed={flags.hq}
              onClick={() => setPlacing(setSidcFlags(sidc, { hq: !flags.hq }))}
            >
              Headquarters
            </button>
          )}
          <button
            type="button"
            class="k-btn t-tog"
            aria-pressed={fields?.status === '1'}
            onClick={() =>
              setPlacing(setSidcPart(sidc, 'status', fields?.status === '1' ? '0' : '1'))
            }
          >
            Planned
          </button>
        </div>
        <label class="k-f">
          <span>Talc</span>
          <select
            class="k-in"
            value={doc.active}
            onChange={(event) => {
              const id = event.currentTarget.value;
              edit((bd) => setActiveTalc(bd, id));
            }}
          >
            {doc.talcs.map((talc) => (
              <option key={talc.id} value={talc.id}>
                {talc.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}

registerTool({
  id: 'unit',
  label: 'Place a unit',
  icon: 'unit',
  shortcut: 'U',
  order: 20,
  cursor: 'copy',
  clearsSelection: true,
  onDown(pointer) {
    const { sidc } = placing.value;
    const id = newId();
    edit((bd) =>
      addUnit(bd, {
        id,
        sidc,
        at: roundLonLat(pointer.lonLat),
        phase: phaseId.value,
      }),
    );
    noteRecent(sidc);
    const talc = findTalc(board.value, board.value.active)?.name ?? 'the board';
    toast(`Placed on ${talc}`, 'Edit', () => {
      setTool('select');
      select(id);
    });
    return 'capture';
  },
  Panel: BuilderPanel,
});
