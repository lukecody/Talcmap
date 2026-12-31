// Text labels: the tool that places them, typing on the map itself, and their inspector. How a
// label is drawn lives in render.ts, which the Talc Pack viewer shares.

import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { LonLat } from '@talcmap/core';
import {
  addLabel,
  deleteItems,
  findItem,
  isLabel,
  newId,
  roundLonLat,
  updateItem,
} from '@talcmap/core';
import { registerCommand } from '../../app/commands.js';
import { registerBoardWidget } from '../../app/slots.js';
import { projection } from '../../map/view.js';
import { board, edit } from '../../state/board.js';
import { canEdit, phaseId, select, selectedId } from '../../state/ui.js';
import type { Tool } from '../../tools/registry.js';
import { registerTool, setTool } from '../../tools/registry.js';
import { LABEL_COLOURS } from './inspector.js';
import './labels.css';
import { LABEL_SIZES, labelRot, labelSize } from './render.js';

/** The colour new labels are written in. */
export const labelColour = signal<string>(LABEL_COLOURS[0]!.colour);

/** The size new labels are written at, in screen pixels. */
export const labelTextSize = signal<number>(14);

const SIZES = [
  { name: 'Small', size: 11 },
  { name: 'Medium', size: 14 },
  { name: 'Large', size: 20 },
] as const;

/** The label being typed on the map: a new one (no id) or one being changed. */
interface Typing {
  id?: string;
  at: LonLat;
  text: string;
  size: number;
  colour: string;
  rot: number;
}

const typing = signal<Typing | null>(null);

/** Starts typing a new label at a position. */
function begin(at: LonLat): void {
  typing.value = {
    at,
    text: '',
    size: labelTextSize.value,
    colour: labelColour.value,
    rot: 0,
  };
}

/** Finishes typing: keeps the words, or with none drops the label. */
function finish(keep: boolean): void {
  const t = typing.value;
  if (!t) return;
  typing.value = null;
  const text = t.text.trim();
  if (t.id) {
    const id = t.id;
    if (!keep) return;
    if (text) edit((b) => updateItem(b, id, { text }));
    else edit((b) => deleteItems(b, [id]));
    return;
  }
  if (!keep || !text) return;
  const id = newId();
  edit((b) =>
    addLabel(b, {
      id,
      text,
      at: t.at,
      size: t.size,
      from: phaseId.value,
      ...(t.colour === LABEL_COLOURS[0]!.colour ? {} : { colour: t.colour }),
    }),
  );
  setTool('select');
  select(id);
}

function LabelEditor(): JSX.Element | null {
  const t = typing.value;
  const p = projection.value;
  const input = useRef<HTMLInputElement>(null);
  const open = t !== null;
  // Take the keyboard as soon as the field is on the page, so the first key typed lands in it.
  useLayoutEffect(() => {
    if (!open) return;
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [open]);
  if (!t || !p || !canEdit()) return null;
  const [x, y] = p.project(t.at);
  return (
    <input
      ref={input}
      class="l-edit"
      aria-label="Label text"
      placeholder="Type a label"
      maxLength={80}
      autocomplete="off"
      spellcheck={false}
      value={t.text}
      size={Math.max(8, t.text.length + 1)}
      style={{
        left: `${x}px`,
        top: `${y}px`,
        fontSize: `${t.size}px`,
        color: t.colour,
        transform: `translate(-50%, -50%) rotate(${t.rot}deg)`,
      }}
      onInput={(event) => {
        typing.value = { ...t, text: event.currentTarget.value };
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          finish(true);
        } else if (event.key === 'Escape') {
          // Stop here, so Escape cancels the typing rather than everything behind it.
          event.preventDefault();
          event.stopPropagation();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
    />
  );
}

registerBoardWidget({ id: 'label-editor', order: 70, Component: LabelEditor });

function TextOptions(): JSX.Element {
  return (
    <>
      {LABEL_COLOURS.map((ink) => (
        <button
          type="button"
          class="t-ink"
          key={ink.colour}
          aria-label={ink.name}
          aria-pressed={ink.colour === labelColour.value}
          style={{ '--c': ink.colour }}
          onClick={() => {
            labelColour.value = ink.colour;
            if (typing.value) typing.value = { ...typing.value, colour: ink.colour };
          }}
        />
      ))}
      <span class="l-sizes" role="group" aria-label="Size">
        {SIZES.map((s) => (
          <button
            type="button"
            class="l-size"
            key={s.name}
            aria-label={`${s.name} text`}
            title={`${s.name} text`}
            aria-pressed={s.size === labelTextSize.value}
            style={{ fontSize: `${9 + SIZES.indexOf(s) * 3}px` }}
            onClick={() => {
              labelTextSize.value = s.size;
              if (typing.value) typing.value = { ...typing.value, size: s.size };
            }}
          >
            A
          </button>
        ))}
      </span>
    </>
  );
}

const text: Tool = {
  id: 'text',
  label: 'Text label',
  icon: 'text',
  shortcut: 'T',
  order: 58,
  cursor: 'text',
  hint: 'Click the map, type, then press Enter.',
  onDeactivate() {
    finish(true);
  },
  onDown() {
    return 'capture';
  },
  onUp(pointer) {
    // The field opens as the press ends: opened any sooner, the press itself would take the
    // keyboard away from it again.
    if (!typing.value) begin(roundLonLat(pointer.lonLat));
  },
  Options: TextOptions,
};
registerTool(text);

registerCommand({
  id: 'label.edit',
  title: 'Change the label’s text',
  group: 'Edit',
  icon: 'text',
  shortcut: 'Enter',
  when() {
    const item = selectedId.value ? findItem(board.value, selectedId.value) : undefined;
    return canEdit() && !!item && isLabel(item) && !typing.value;
  },
  run() {
    const item = selectedId.value ? findItem(board.value, selectedId.value) : undefined;
    if (!item || !isLabel(item)) return;
    typing.value = {
      id: item.id,
      at: item.at,
      text: item.text,
      size: Math.max(LABEL_SIZES.min, labelSize(item)),
      colour: typeof item.colour === 'string' ? item.colour : LABEL_COLOURS[0]!.colour,
      rot: labelRot(item),
    };
  },
});
