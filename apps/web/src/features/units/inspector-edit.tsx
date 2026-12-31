// The editing half of the unit inspector: names, side, type, size, status, the marks around the
// frame and the text amplifiers. Editor only; the Talc Pack viewer never loads this file.

import type { JSX } from 'preact';
import type { Affiliation, Arm, UnitItem } from '@talcmap/core';
import {
  AFFILIATIONS,
  ARMS,
  clearUnitMove,
  findPhase,
  positionAt,
  setSidcAffiliation,
  setSidcFlags,
  setSidcPart,
  setSidcSymbol,
  sidcAffiliation,
  sidcFlags,
  sidcOptions,
  splitSidc,
  symbolSetValue,
  toNumberSidc,
  unitLeaves,
  unitReturns,
  updateItem,
  updateUnit,
} from '@talcmap/core';
import { TalcField, useRequestedFocus } from '../../app/fields.js';
import { showDialog } from '../../app/slots.js';
import { coordinateFormatter } from '../../map/formatters.js';
import { basemap, projection } from '../../map/view.js';
import { board, edit } from '../../state/board.js';
import { symbolTitle } from '../../state/symbols.js';
import { phaseId } from '../../state/ui.js';
import { Icon, Seg } from '../../ui/index.js';
import type { AmplifierField } from './amplifiers.js';
import { AMPLIFIER_FIELDS, amplifierText, withAmplifier } from './amplifiers.js';
import { unitEditor } from './inspector.js';
import { symbolData, symbolStandard } from './symbols.js';

const SIDES = (Object.keys(AFFILIATIONS) as Affiliation[]).map((a) => ({
  value: a,
  label: AFFILIATIONS[a].name,
}));

function AmplifierInput({ unit, field }: { unit: UnitItem; field: AmplifierField }): JSX.Element {
  const value = amplifierText(unit, field.key);
  const set = (text: string): void => {
    edit((b) => updateItem(b, unit.id, { mods: withAmplifier(unit, field, text) }), {
      key: `${unit.id}:mods.${field.key}`,
    });
  };
  return (
    <label class="k-f">
      <span>{field.label}</span>
      {field.kind === 'choice' ? (
        <select class="k-in" value={value} onChange={(e) => set(e.currentTarget.value)}>
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          class="k-in"
          value={value}
          maxLength={field.maxLength}
          placeholder={field.placeholder}
          inputMode={field.kind === 'degrees' ? 'numeric' : undefined}
          onInput={(e) => set(e.currentTarget.value)}
        />
      )}
    </label>
  );
}

/** The controls that change the symbol itself: side, type, size, status and the marks around it. */
function SymbolFields({ unit }: { unit: UnitItem }): JSX.Element {
  const standard = symbolStandard.value;
  // Reading the table signal redraws the lists once the table has loaded.
  const table = symbolData.value;
  // A letter code is edited as its number equivalent; the first change converts the unit.
  const sidc = toNumberSidc(unit.sidc);
  const fields = sidc ? splitSidc(sidc) : null;
  const setSidc = (next: string): void => {
    if (next !== unit.sidc) edit((b) => updateUnit(b, unit.id, { sidc: next }));
  };
  if (!sidc || !fields) {
    return (
      <label class="k-f">
        <span>Symbol code</span>
        <input
          class="k-in"
          value={unit.sidc}
          maxLength={30}
          spellcheck={false}
          onChange={(e) => {
            const text = e.currentTarget.value.trim();
            if (text) setSidc(toNumberSidc(text) ?? text);
          }}
        />
      </label>
    );
  }
  const set = symbolSetValue(fields.symbolSet);
  const flags = sidcFlags(sidc);
  const plain = fields.modifier1 === '00' && fields.modifier2 === '00';
  const arm = (Object.keys(ARMS) as Arm[]).find(
    (fn) => plain && fields.symbolSet === '10' && ARMS[fn].entity === fields.entity,
  );
  const sizes =
    set && set.amplifier !== 'none' ? sidcOptions(sidc, 'amplifier', { standard, table }) : [];
  const marks = sidcOptions(sidc, 'hq').map((option) => option.code);
  return (
    <>
      <div class="k-f">
        <span class="k-flab">Side</span>
        <Seg
          label="Side"
          options={SIDES}
          value={sidcAffiliation(sidc) ?? undefined}
          onChange={(a) => setSidc(setSidcAffiliation(sidc, a))}
        />
      </div>
      <label class="k-f">
        <span>Type</span>
        <select
          class="k-in"
          value={arm ?? ''}
          onChange={(e) => {
            const fn = e.currentTarget.value as Arm | '';
            if (fn) setSidc(setSidcSymbol(sidc, { set: '10', entity: ARMS[fn].entity }));
          }}
        >
          {!arm && <option value="">{symbolTitle(sidc)}</option>}
          {(Object.keys(ARMS) as Arm[]).map((fn) => (
            <option key={fn} value={fn}>
              {ARMS[fn].name}
            </option>
          ))}
        </select>
      </label>
      {sizes.length > 1 && (
        <label class="k-f">
          <span>{set?.amplifier === 'echelon' ? 'Size' : 'How it moves'}</span>
          <select
            class="k-in"
            value={fields.amplifier}
            onChange={(e) => setSidc(setSidcPart(sidc, 'amplifier', e.currentTarget.value))}
          >
            {sizes.map((option) => (
              <option key={option.code} value={option.code}>
                {option.hint ? `${option.hint} ` : ''}
                {option.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        class="k-btn u-all"
        onClick={() =>
          showDialog('symbol-picker', {
            sidc,
            onPick: (picked: string) => setSidc(picked),
          })
        }
      >
        <Icon name="grid" size={16} />
        All symbols
      </button>
      <label class="k-f">
        <span>Status</span>
        <select
          class="k-in"
          value={fields.status}
          onChange={(e) => setSidc(setSidcPart(sidc, 'status', e.currentTarget.value))}
        >
          {sidcOptions(sidc, 'status').map((option) => (
            <option key={option.code} value={option.code}>
              {option.code === '0' ? 'There now' : option.name}
            </option>
          ))}
        </select>
      </label>
      <div class="k-row u-marks" role="group" aria-label="Marks">
        {marks.includes('2') && (
          <button
            type="button"
            class="k-btn t-tog"
            aria-pressed={flags.hq}
            onClick={() => setSidc(setSidcFlags(sidc, { hq: !flags.hq }))}
          >
            Headquarters
          </button>
        )}
        {marks.includes('4') && (
          <button
            type="button"
            class="k-btn t-tog"
            aria-pressed={flags.taskForce}
            onClick={() => setSidc(setSidcFlags(sidc, { taskForce: !flags.taskForce }))}
          >
            Task force
          </button>
        )}
        {marks.includes('1') && (
          <button
            type="button"
            class="k-btn t-tog"
            aria-pressed={flags.dummy}
            onClick={() => setSidc(setSidcFlags(sidc, { dummy: !flags.dummy }))}
          >
            Dummy
          </button>
        )}
      </div>
    </>
  );
}

function UnitEditor({ unit }: { unit: UnitItem }): JSX.Element {
  const desRef = useRequestedFocus('designation');
  const doc = board.value;
  const phase = phaseId.value;
  const set = (patch: Partial<Omit<UnitItem, 'id' | 'kind'>>, key?: string): void => {
    edit((b) => updateUnit(b, unit.id, patch), key ? { key: `${unit.id}:${key}` } : {});
  };
  const here = positionAt(doc, unit, phase);
  const moves = doc.phases.filter((p) => unit.pos[p.id]).map((p) => p.name);
  const gone = doc.phases.find((p) => unit.pos[p.id] === null);
  const formatter = coordinateFormatter(basemap.value?.formatter);
  const phaseName = findPhase(doc, phase)?.name ?? '';
  const isFirst = doc.phases[0]?.id === phase;
  const number = toNumberSidc(unit.sidc);
  const equipment =
    symbolSetValue(splitSidc(number ?? '')?.symbolSet ?? '')?.amplifier !== 'echelon';
  const offered = AMPLIFIER_FIELDS.filter(
    (field) => field.suits !== 'equipment' || equipment || amplifierText(unit, field.key),
  );
  const extra = offered.filter((field) => field.more);
  const used = extra.filter((field) => amplifierText(unit, field.key)).length;
  return (
    <>
      <section class="t-form">
        <h4>Edit</h4>
        <div class="k-two">
          <label class="k-f">
            <span>Name on the map</span>
            <input
              class="k-in"
              ref={desRef}
              value={unit.designation}
              maxLength={12}
              placeholder="e.g. 2"
              onInput={(e) => set({ designation: e.currentTarget.value }, 'designation')}
            />
          </label>
          <label class="k-f">
            <span>Belongs to</span>
            <input
              class="k-in"
              value={unit.higher}
              maxLength={30}
              placeholder="e.g. B Coy"
              onInput={(e) => set({ higher: e.currentTarget.value }, 'higher')}
            />
          </label>
        </div>
        <SymbolFields unit={unit} />
        {offered
          .filter((field) => !field.more)
          .map((field) => (
            <AmplifierInput key={field.key} unit={unit} field={field} />
          ))}
        <details class="u-moref">
          <summary>
            More text around the symbol
            {used > 0 && <span class="k-mut"> · {used} set</span>}
          </summary>
          <div class="u-morein">
            {extra.map((field) => (
              <AmplifierInput key={field.key} unit={unit} field={field} />
            ))}
          </div>
        </details>
        <TalcField item={unit} />
        <label class="k-f">
          <span>Notes</span>
          <textarea
            class="k-in"
            rows={2}
            maxLength={400}
            placeholder="Anything the brief should say about it"
            value={unit.note}
            onInput={(e) => set({ note: e.currentTarget.value }, 'note')}
          />
        </label>
      </section>
      <section>
        <h4>In this phase</h4>
        <p class="k-note">
          {here
            ? `${formatter.prefix} ${formatter.format(here)}. `
            : 'Not on the board in this phase. '}
          Drag it on the map to set where it is in <b>{phaseName}</b>.
        </p>
        <p class="k-note t-mt">
          Moves in: {moves.length ? moves.join(', ') : 'none'}
          {gone ? `. Leaves in: ${gone.name}` : ''}.
        </p>
        <div class="k-acts t-mt">
          {here ? (
            <button
              type="button"
              class="k-btn"
              onClick={() => edit((b) => unitLeaves(b, unit.id, phase))}
            >
              Leaves the board here
            </button>
          ) : (
            <button
              type="button"
              class="k-btn"
              onClick={() =>
                edit((b) => unitReturns(b, unit.id, phase, projection.value?.centre ?? [0, 0]))
              }
            >
              Bring it back here
            </button>
          )}
          {unit.pos[phase] !== undefined && !isFirst && Object.keys(unit.pos).length > 1 && (
            <button
              type="button"
              class="k-btn"
              onClick={() => edit((b) => clearUnitMove(b, unit.id, phase))}
            >
              Undo this phase’s move
            </button>
          )}
        </div>
      </section>
    </>
  );
}

unitEditor.value = UnitEditor;
