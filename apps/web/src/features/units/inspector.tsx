// The unit inspector: explains the symbol in plain English. This file is shared with the Talc
// Pack viewer, so it holds only the read-only part and must not reach the symbol table or
// milsymbol: explanations come from state/symbols.ts. The editing controls are in
// inspector-edit.tsx, which the editor plugs in through `unitEditor`.

import { signal } from '@preact/signals';
import type { ComponentType, JSX } from 'preact';
import type { UnitItem } from '@talcmap/core';
import type { InspectorProps } from '../../app/slots.js';
import { registerInspector, showDialog } from '../../app/slots.js';
import { explainSymbol, symbolSvg } from '../../state/symbols.js';
import { Icon, Markup } from '../../ui/index.js';
import './render.js';
import './units.css';

/** The editing half of the inspector, when this build has one (the editor does). */
export const unitEditor = signal<ComponentType<{ unit: UnitItem }> | null>(null);

function UnitTop({ unit, readOnly }: { unit: UnitItem; readOnly: boolean }): JSX.Element {
  const x = explainSymbol(unit);
  const names = [unit.designation, unit.higher].filter(Boolean).join(' · ');
  return (
    <div class="t-top2">
      <div class="k-draw t-draw u-draw">
        <Markup svg={symbolSvg(unit.sidc, 130, unit)} />
      </div>
      <div>
        <h3>{x.title}</h3>
        {names && <p class="k-note t-mt">{names}</p>}
      </div>
      <div class="u-reference">
        <details open={readOnly}>
          <summary>How to read it</summary>
          <dl class="t-parts">
            {x.parts.map((part) => (
              <>
                <dt>{part.key}</dt>
                <dd>
                  <b>{part.value}</b>
                  <small>{part.meaning}</small>
                </dd>
              </>
            ))}
          </dl>
          <p class="t-sidc">
            Symbol code <code>{x.sidc}</code>
          </p>
          {x.letterSidc && (
            <p class="t-sidc t-sidc2">
              MIL-STD-2525C <code>{x.letterSidc}</code>
            </p>
          )}
        </details>
        {!readOnly && (
          <button
            type="button"
            class="k-btn u-explain"
            onClick={() => showDialog('symbol-builder', { sidc: unit.sidc, unitId: unit.id })}
          >
            <Icon name="key" size={16} />
            Explain the code
          </button>
        )}
      </div>
    </div>
  );
}

function UnitInspector({ item: unit, readOnly }: InspectorProps<UnitItem>): JSX.Element {
  const Editor = readOnly ? null : unitEditor.value;
  return (
    <>
      <UnitTop unit={unit} readOnly={readOnly || !Editor} />
      {Editor ? (
        <Editor unit={unit} />
      ) : (
        unit.note && (
          <section>
            <h4>Notes</h4>
            <p class="t-note">{unit.note}</p>
          </section>
        )
      )}
    </>
  );
}

registerInspector<UnitItem>({
  kind: 'unit',
  heading: 'Unit',
  Body: UnitInspector,
  canDuplicate: true,
});
