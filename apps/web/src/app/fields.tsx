// Form pieces shared by the inspectors: the talc and phase pickers every item has, and a renderer
// for the declarative fields a graphic type lists (see InspectorField in overlay/registry.ts).

import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Item } from '@talcmap/core';
import { updateItem } from '@talcmap/core';
import type { InspectorField } from '../overlay/index.js';
import { board, edit } from '../state/board.js';
import { Seg } from '../ui/controls.js';

const focusRequest = signal<string | null>(null);

/** Asks the inspector to put the cursor in a field (by its key) once it is on screen. */
export function requestFieldFocus(key: string): void {
  focusRequest.value = key;
}

/** Focuses and selects an input when it is the field that was asked for. */
export function useRequestedFocus(key: string): { current: HTMLInputElement | null } {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusRequest.value !== key || !ref.current) return;
    focusRequest.value = null;
    ref.current.focus({ preventScroll: true });
    ref.current.select();
  });
  return ref;
}

function read(item: Item, key: string): unknown {
  let value: unknown = item;
  for (const part of key.split('.')) {
    if (typeof value !== 'object' || value === null) return undefined;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

/** The patch that sets a dotted path in an item, copying the objects along the way. */
function patchFor(item: Item, key: string, value: unknown): Record<string, unknown> {
  const parts = key.split('.');
  const top = parts[0]!;
  if (parts.length === 1) return { [top]: value };
  const build = (source: unknown, rest: string[]): unknown => {
    const [head, ...tail] = rest;
    const base =
      typeof source === 'object' && source !== null ? (source as Record<string, unknown>) : {};
    return { ...base, [head!]: tail.length ? build(base[head!], tail) : value };
  };
  return { [top]: build((item as Record<string, unknown>)[top], parts.slice(1)) };
}

/** Changes one field of an item, as one undo step per run of typing. */
export function setItemField(item: Item, key: string, value: unknown): void {
  edit((b) => updateItem(b, item.id, patchFor(item, key, value)), { key: `${item.id}:${key}` });
}

function TextField({
  item,
  field,
}: {
  item: Item;
  field: InspectorField & { kind: 'text' };
}): JSX.Element {
  const ref = useRequestedFocus(field.key);
  const value = read(item, field.key);
  return (
    <label class="k-f">
      <span>{field.label}</span>
      <input
        class="k-in"
        ref={ref}
        value={typeof value === 'string' ? value : ''}
        maxLength={field.maxLength ?? 60}
        placeholder={field.placeholder}
        style={field.upper ? { textTransform: 'uppercase' } : undefined}
        onInput={(event) => {
          const text = event.currentTarget.value;
          setItemField(item, field.key, field.upper ? text.toUpperCase() : text);
        }}
      />
    </label>
  );
}

/** Renders a list of declarative fields for an item. */
export function ItemFields({
  item,
  fields,
}: {
  item: Item;
  fields: readonly InspectorField[];
}): JSX.Element {
  return (
    <>
      {fields.map((field) => {
        if (field.kind === 'text') return <TextField key={field.key} item={item} field={field} />;
        const value = read(item, field.key);
        if (field.kind === 'choice') {
          return (
            <div class="k-f" key={field.key}>
              <span class="k-flab">{field.label}</span>
              <Seg
                label={field.label}
                options={field.options}
                value={typeof value === 'string' ? value : field.default}
                onChange={(next) => setItemField(item, field.key, next)}
              />
            </div>
          );
        }
        return (
          <label class="k-f" key={field.key}>
            <span>{field.label}</span>
            <input
              class="k-in"
              type="number"
              min={field.min}
              max={field.max}
              step={field.step}
              value={typeof value === 'number' ? value : ''}
              onInput={(event) => {
                const n = event.currentTarget.valueAsNumber;
                if (Number.isFinite(n)) setItemField(item, field.key, n);
              }}
            />
          </label>
        );
      })}
    </>
  );
}

/** A picker for the talc an item sits on. */
export function TalcField({ item }: { item: Item }): JSX.Element {
  return (
    <label class="k-f">
      <span>Talc</span>
      <select
        class="k-in"
        value={typeof item.talc === 'string' ? item.talc : ''}
        onChange={(event) => {
          const talc = event.currentTarget.value;
          edit((b) => updateItem(b, item.id, { talc }));
        }}
      >
        {board.value.talcs.map((talc) => (
          <option key={talc.id} value={talc.id}>
            {talc.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function PhaseField({
  item,
  field,
  label,
  open,
}: {
  item: Item;
  field: 'from' | 'until';
  label: string;
  open: string;
}): JSX.Element {
  const value = (item as Record<string, unknown>)[field];
  const phases = board.value.phases;
  const known = typeof value === 'string' && phases.some((p) => p.id === value);
  return (
    <label class="k-f">
      <span>{label}</span>
      <select
        class="k-in"
        value={known ? value : ''}
        onChange={(event) => {
          const next = event.currentTarget.value || undefined;
          edit((b) => updateItem(b, item.id, { [field]: next }));
        }}
      >
        <option value="">{open}</option>
        {phases.map((phase, i) => (
          <option key={phase.id} value={phase.id}>
            {i} · {phase.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The fields every graphic, ink stroke and label has: its talc and the phases it shows in. */
export function SpanFields({ item }: { item: Item }): JSX.Element {
  return (
    <>
      <TalcField item={item} />
      <div class="k-two">
        <PhaseField item={item} field="from" label="Shows from" open="The start" />
        <PhaseField item={item} field="until" label="Shows until" open="The end" />
      </div>
    </>
  );
}
