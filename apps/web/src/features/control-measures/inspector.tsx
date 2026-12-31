// The control measure inspector. Read-only in brief mode and in the Talc Pack viewer.

import type { ComponentType, JSX } from 'preact';
import type { GraphicItem } from '@talcmap/core';
import { graphicLabel, graphicType } from '@talcmap/core';
import { ItemFields, SpanFields } from '../../app/fields.js';
import type { InspectorProps } from '../../app/slots.js';
import { registerInspector } from '../../app/slots.js';
import { graphicDef } from '../../overlay/index.js';
import './render.js';

const extras = new Map<string, ComponentType<{ item: GraphicItem }>>();

/**
 * Adds controls of a type's own to the inspector, after its declarative fields: for what a list
 * of fields cannot say (a range ring's presets, an arc's bearings).
 */
export function registerGraphicExtra(
  type: string,
  Component: ComponentType<{ item: GraphicItem }>,
): void {
  extras.set(type, Component);
}

function GraphicInspector({ item: graphic, readOnly }: InspectorProps<GraphicItem>): JSX.Element {
  const type = graphicType(graphic.type);
  const fields = graphicDef(graphic.type)?.fields ?? [];
  const Extra = extras.get(graphic.type);
  const top = (
    <div>
      <h3>{graphicLabel(graphic) || type?.name || 'Graphic'}</h3>
      <p class="t-why">
        {type?.description ?? 'A graphic from a newer version of Talcmap, drawn as a plain line.'}
      </p>
    </div>
  );
  if (readOnly) return top;
  return (
    <>
      {top}
      <section class="t-form">
        <h4>Edit</h4>
        <ItemFields item={graphic} fields={fields} />
        {Extra && <Extra item={graphic} />}
        <SpanFields item={graphic} />
        <p class="k-note">
          Drag the white dots to reshape it and the small dots to add a point. Double-click a dot to
          remove it. Drag the line to move it.
        </p>
      </section>
    </>
  );
}

registerInspector<GraphicItem>({
  kind: 'graphic',
  heading: (graphic) => graphicType(graphic.type)?.name ?? 'Graphic',
  Body: GraphicInspector,
  canDuplicate: true,
});
