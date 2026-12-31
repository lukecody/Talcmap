// The chinagraph inspector. Read-only in brief mode and in the Talc Pack viewer.

import type { JSX } from 'preact';
import type { InkItem } from '@talcmap/core';
import { CHINAGRAPH, updateInk } from '@talcmap/core';
import { SpanFields } from '../../app/fields.js';
import type { InspectorProps } from '../../app/slots.js';
import { registerInspector } from '../../app/slots.js';
import { edit } from '../../state/board.js';
import { Seg } from '../../ui/index.js';
import { INK_COLOURS, INK_WIDTHS, inkWidth } from './render.js';

function InkInspector({ item: ink, readOnly }: InspectorProps<InkItem>): JSX.Element {
  const top = (
    <div>
      <h3>{CHINAGRAPH.name}</h3>
      <p class="t-why">{CHINAGRAPH.description}</p>
    </div>
  );
  if (readOnly) return top;
  return (
    <>
      {top}
      <section class="t-form">
        <h4>Edit</h4>
        <div class="k-f">
          <span class="k-flab">Colour</span>
          <Seg
            label="Colour"
            options={INK_COLOURS.map((c) => ({ value: c.colour, label: c.name, swatch: c.colour }))}
            value={ink.colour ?? INK_COLOURS[0].colour}
            onChange={(colour) => edit((b) => updateInk(b, ink.id, { colour }))}
          />
        </div>
        <div class="k-f">
          <span class="k-flab">Width</span>
          <Seg
            label="Width"
            options={INK_WIDTHS.map((w) => ({ value: String(w.width), label: w.name }))}
            value={String(inkWidth(ink))}
            onChange={(width) => edit((b) => updateInk(b, ink.id, { width: Number(width) }))}
          />
        </div>
        <SpanFields item={ink} />
      </section>
    </>
  );
}

registerInspector<InkItem>({
  kind: 'ink',
  heading: CHINAGRAPH.name,
  Body: InkInspector,
  canDuplicate: true,
});
