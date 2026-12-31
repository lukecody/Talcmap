// The text label inspector. Read-only in brief mode and in the Talc Pack viewer.

import type { JSX } from 'preact';
import type { LabelItem } from '@talcmap/core';
import { CHINAGRAPH } from '@talcmap/core';
import { ItemFields, SpanFields } from '../../app/fields.js';
import type { InspectorProps } from '../../app/slots.js';
import { registerInspector } from '../../app/slots.js';
import type { InspectorField } from '../../overlay/index.js';
import { LABEL_SIZES } from './render.js';

/** The colours a label can be: the chinagraph colours, black first. */
export const LABEL_COLOURS = [...CHINAGRAPH.colours].sort(
  (a, b) => Number(b.name === 'Black') - Number(a.name === 'Black'),
);

const FIELDS: readonly InspectorField[] = [
  { kind: 'text', key: 'text', label: 'Text', maxLength: 80 },
  {
    kind: 'choice',
    key: 'colour',
    label: 'Colour',
    default: '#101012',
    options: LABEL_COLOURS.map((c) => ({ value: c.colour, label: c.name, swatch: c.colour })),
  },
  {
    kind: 'number',
    key: 'size',
    label: 'Size',
    min: LABEL_SIZES.min,
    max: LABEL_SIZES.max,
    step: 1,
  },
  { kind: 'number', key: 'rot', label: 'Turn (degrees)', min: -180, max: 180, step: 5 },
];

function LabelInspector({ item: label, readOnly }: InspectorProps<LabelItem>): JSX.Element {
  if (readOnly) return <h3>{label.text}</h3>;
  return (
    <section class="t-form">
      <ItemFields item={label} fields={FIELDS} />
      <SpanFields item={label} />
      <p class="k-note">
        Double-click the text to change it on the map. Drag the dot above it to turn it and the dot
        at its corner to resize it.
      </p>
    </section>
  );
}

registerInspector<LabelItem>({
  kind: 'label',
  heading: 'Label',
  Body: LabelInspector,
  canDuplicate: true,
});
