// The symbol builder: one symbol drawn large, with its 20-digit code split into colour-keyed
// parts. Every part has a row that names it, says in plain English what it means and how it
// shows, and lets you change it; the drawing marks what the part controls. Paste any code,
// number or letter, to have it read back. The result can be copied, saved as a picture, placed
// on the map or applied to the unit the dialog was opened from.

import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { SidcPartExplanation, SymbolStandard } from '@talcmap/core';
import {
  BLANK_SIDC,
  explainSidc,
  findItem,
  isUnit,
  numberToLetterSidc,
  setSidcFlags,
  setSidcPart,
  sidcFlags,
  sidcOptions,
  splitSidc,
  toNumberSidc,
  updateUnit,
} from '@talcmap/core';
import { registerCommand } from '../../app/commands.js';
import { copyWithFallback } from '../../app/copy.js';
import { registerDialog, showDialog } from '../../app/slots.js';
import { canvasBlob, svgImage } from '../../io/raster.js';
import type { FileType } from '../../platform/index.js';
import { platform } from '../../platform/index.js';
import { board, edit } from '../../state/board.js';
import { canEdit, selection } from '../../state/ui.js';
import { DialogHeader, Icon, Seg, toast } from '../../ui/index.js';
import { placeSymbol, placing } from '../units/placing.js';
import {
  ensureSymbolTable,
  largeSymbol,
  setSymbolStandard,
  symbolData,
  symbolStandard,
} from '../units/symbols.js';
import type { Box } from './diff.js';
import { diffBox, padBox } from './diff.js';
import './builder.css';

/** What the builder dialog is opened with. */
export interface SymbolBuilderProps {
  /** The code to open on, number or letter. */
  sidc?: string;
  /** The unit being edited, when it was opened from one: the result can be applied to it. */
  unitId?: string;
}

/** A part of a code as the builder lists it: the ten parts, and the 2525E tail when there is one. */
type PartId = SidcPartExplanation['id'];

/** One colour per part of the code, shared by its digits, its row and its mark on the drawing. */
export const PART_COLOURS: Readonly<Record<PartId, string>> = {
  version: '#6b6c74',
  context: '#8a5cd0',
  identity: '#2f62d9',
  symbolSet: '#0c8a8a',
  status: '#b76e00',
  hq: '#b8437a',
  amplifier: '#23894a',
  entity: '#c8372d',
  modifier1: '#5a55c8',
  modifier2: '#96592a',
  extra: '#6b6c74',
};

const STANDARDS = [
  { value: 'APP6', label: 'APP-6' },
  { value: '2525', label: 'MIL-STD-2525' },
] as const;

const SVG_FILE: FileType = {
  description: 'SVG picture',
  mime: 'image/svg+xml',
  extensions: ['.svg'],
};
const PNG_FILE: FileType = { description: 'PNG picture', mime: 'image/png', extensions: ['.png'] };

// The drawing area. The middle of the frame sits at a fixed point, so marks added around it
// (a size mark above, a staff below) grow outwards and two drawings can be compared.
const STAGE = { w: 300, h: 236, cx: 150, cy: 120, size: 46 };

function stagePlace(
  sidc: string,
  standard: SymbolStandard,
): { svg: string; left: number; top: number } {
  const drawn = largeSymbol(sidc, STAGE.size, standard);
  return { svg: drawn.svg, left: STAGE.cx - drawn.cx, top: STAGE.cy - drawn.cy };
}

async function stagePixels(sidc: string, standard: SymbolStandard): Promise<Uint8ClampedArray> {
  const placed = stagePlace(sidc, standard);
  const image = await svgImage(placed.svg);
  const canvas = document.createElement('canvas');
  canvas.width = STAGE.w;
  canvas.height = STAGE.h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('This browser cannot draw pictures.');
  g.drawImage(image, placed.left, placed.top);
  return g.getImageData(0, 0, STAGE.w, STAGE.h).data;
}

/** Where two codes draw differently, in the drawing area. Null when they look the same. */
async function changedBox(a: string, b: string, standard: SymbolStandard): Promise<Box | null> {
  if (a === b) return null;
  try {
    const [before, after] = await Promise.all([stagePixels(a, standard), stagePixels(b, standard)]);
    const box = diffBox(before, after, STAGE.w, STAGE.h);
    return box ? padBox(box, 5, STAGE.w, STAGE.h) : null;
  } catch {
    return null;
  }
}

/**
 * The same code with one part taken away or swapped, to find what that part draws: no size mark,
 * no modifier, another side. Null when the part draws nothing as it stands.
 */
function withoutPart(sidc: string, part: PartId): string | null {
  const fields = splitSidc(sidc);
  if (!fields || part === 'extra') return null;
  const swap = (code: string): string | null => {
    const next = setSidcPart(sidc, part, code);
    return next === sidc ? null : next;
  };
  switch (part) {
    case 'context':
    case 'hq':
      return swap('0');
    case 'amplifier':
    case 'modifier1':
    case 'modifier2':
      return swap('00');
    case 'entity':
      return swap('000000');
    case 'status':
      return swap(fields.status === '0' ? '1' : '0');
    case 'identity':
      return swap(fields.identity === '3' ? '6' : '3');
    case 'symbolSet': {
      // Another frame family, with nothing inside either, so only the frame differs.
      const empty = setSidcPart(sidc, 'entity', '000000');
      const other = setSidcPart(empty, 'symbolSet', fields.symbolSet === '01' ? '10' : '01');
      return other === sidc ? null : other;
    }
    default:
      return null;
  }
}

function digitsLabel(part: SidcPartExplanation): string {
  return part.length === 1
    ? `Digit ${part.start + 1}`
    : `Digits ${part.start + 1} to ${part.start + part.length}`;
}

function PartControl({
  sidc,
  part,
  change,
}: {
  sidc: string;
  part: SidcPartExplanation;
  change: (next: string, part: PartId) => void;
}): JSX.Element | null {
  const table = symbolData.value;
  const standard = symbolStandard.value;
  if (part.id === 'extra') return null;
  if (part.id === 'hq') {
    const codes = sidcOptions(sidc, 'hq').map((option) => option.code);
    const flags = sidcFlags(sidc);
    const toggle = (
      key: 'hq' | 'taskForce' | 'dummy',
      label: string,
      bit: string,
    ): JSX.Element | null =>
      codes.includes(bit) ? (
        <button
          type="button"
          class="k-btn t-tog"
          aria-pressed={flags[key]}
          onClick={() => change(setSidcFlags(sidc, { [key]: !flags[key] }), 'hq')}
        >
          {label}
        </button>
      ) : null;
    return (
      <div class="sb-ctl sb-togs" role="group" aria-label={part.label}>
        {toggle('hq', 'Headquarters', '2')}
        {toggle('taskForce', 'Task force', '4')}
        {toggle('dummy', 'Dummy', '1')}
      </div>
    );
  }
  const id = part.id;
  const options = sidcOptions(sidc, id, { table, standard });
  if (!options.length) return null;
  const known = options.some((option) => option.code === part.code);
  return (
    <div class="sb-ctl">
      <select
        class="k-in"
        aria-label={part.label}
        value={part.code}
        onChange={(event) => change(setSidcPart(sidc, id, event.currentTarget.value), id)}
      >
        {!known && <option value={part.code}>{part.name}</option>}
        {options.map((option) => (
          <option key={option.code} value={option.code} disabled={option.selectable === false}>
            {'  '.repeat(option.level ?? 0)}
            {option.hint && id === 'amplifier' ? `${option.hint}  ` : ''}
            {option.name}
          </option>
        ))}
      </select>
      {id === 'entity' && (
        <button
          type="button"
          class="k-btn"
          onClick={() =>
            showDialog('symbol-picker', {
              sidc,
              onPick: (picked: string) => change(picked, 'entity'),
            })
          }
        >
          <Icon name="grid" size={16} />
          Browse
        </button>
      )}
    </div>
  );
}

function BuilderDialog({
  props,
  close,
}: {
  props: SymbolBuilderProps;
  close: () => void;
}): JSX.Element {
  const table = symbolData.value;
  const standard = symbolStandard.value;
  const [sidc, setSidc] = useState(() => toNumberSidc(props.sidc ?? '') ?? BLANK_SIDC);
  const [text, setText] = useState(props.sidc && toNumberSidc(props.sidc) ? props.sidc : sidc);
  const [problem, setProblem] = useState('');
  const [mark, setMark] = useState<{ box: Box; part: PartId; flash: number } | null>(null);
  const rows = useRef<HTMLDivElement>(null);
  const job = useRef(0);
  useEffect(() => {
    void ensureSymbolTable().then(() => {
      // A letter code passed in can only be read once the table is here.
      const read = toNumberSidc(props.sidc ?? '');
      if (read && props.sidc && !/^\d+$/.test(props.sidc.trim())) setSidc(read);
    });
  }, []);
  const x = explainSidc(sidc, { table, standard });
  const placed = stagePlace(sidc, standard);
  const unit = props.unitId ? findItem(board.value, props.unitId) : undefined;

  /** Marks on the drawing what a change altered (flashing) or what a part controls (steady). */
  const show = (from: string | null, to: string, part: PartId, flash: boolean): void => {
    const mine = ++job.current;
    if (!from) {
      setMark(null);
      return;
    }
    void changedBox(from, to, standard).then((box) => {
      if (mine !== job.current) return;
      setMark(box ? { box, part, flash: flash ? mine : 0 } : null);
    });
  };
  const change = (next: string, part: PartId): void => {
    if (next === sidc) return;
    setSidc(next);
    setText(next);
    setProblem('');
    show(sidc, next, part, true);
  };
  const probe = (part: PartId): void => show(withoutPart(sidc, part), sidc, part, false);
  const unprobe = (): void => {
    if (mark && !mark.flash) show(null, sidc, 'version', false);
  };
  const typed = (value: string): void => {
    setText(value);
    const clean = value.trim();
    if (!clean) {
      setProblem('');
      return;
    }
    const read = toNumberSidc(clean, { table });
    if (read) {
      setProblem('');
      if (read !== sidc) {
        setSidc(read);
        show(null, read, 'version', false);
      }
    } else {
      setProblem(
        explainSidc(clean, { table, standard }).issues[0]?.message ??
          'This is not a symbol code. Use 20 digits, or 15 letters for the older form.',
      );
    }
  };
  const letter = table ? numberToLetterSidc(sidc, table) : null;
  const fromLetters = /[a-z]/i.test(text) && toNumberSidc(text.trim(), { table }) === sidc;
  const picture = (): string => largeSymbol(sidc, 80, standard).svg;
  const savePng = async (): Promise<Blob> => {
    const drawn = largeSymbol(sidc, 80, standard);
    const image = await svgImage(drawn.svg);
    const scale = 3;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(drawn.width * scale);
    canvas.height = Math.ceil(drawn.height * scale);
    const g = canvas.getContext('2d');
    if (!g) throw new Error('This browser cannot draw pictures.');
    g.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvasBlob(canvas);
  };
  const download = async (kind: 'svg' | 'png'): Promise<void> => {
    try {
      const saved = await platform().saveFile(
        kind === 'svg'
          ? { name: `symbol-${sidc}.svg`, type: SVG_FILE, data: picture() }
          : { name: `symbol-${sidc}.png`, type: PNG_FILE, data: await savePng() },
      );
      if (saved) toast(`Saved ${saved}`);
    } catch {
      toast('The picture could not be saved.');
    }
  };
  const copyPng = async (): Promise<void> => {
    try {
      const blob = await savePng();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('Picture copied');
    } catch {
      toast('This browser will not copy pictures. Save it as a PNG instead.');
    }
  };
  const jump = (part: PartId): void => {
    const row = rows.current?.querySelector<HTMLElement>(`[data-part="${part}"]`);
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    row?.querySelector<HTMLElement>('select, button')?.focus({ preventScroll: true });
    probe(part);
  };

  return (
    <>
      <DialogHeader title="Symbol builder" close={close} />
      <div class="sb">
        <div class="sb-left">
          <div class="sb-stage" style={{ width: `${STAGE.w}px`, height: `${STAGE.h}px` }}>
            <span
              class="sb-sym"
              aria-hidden="true"
              style={{ left: `${placed.left}px`, top: `${placed.top}px` }}
              dangerouslySetInnerHTML={{ __html: placed.svg }}
            />
            {mark && (
              <i
                key={mark.flash}
                class={`sb-mark${mark.flash ? ' flash' : ''}`}
                data-part={mark.part}
                style={{
                  left: `${mark.box.x}px`,
                  top: `${mark.box.y}px`,
                  width: `${mark.box.w}px`,
                  height: `${mark.box.h}px`,
                  '--c': PART_COLOURS[mark.part],
                }}
              />
            )}
          </div>
          <h3 class="sb-title">{x.title}</h3>
          {x.does && <p class="k-note sb-does">{x.does}</p>}
          <div class="sb-code" role="group" aria-label="The code, part by part">
            {x.parts.map((part) => (
              <button
                type="button"
                key={part.id}
                class="sb-chip"
                data-part={part.id}
                style={{ '--c': PART_COLOURS[part.id] }}
                title={`${part.plain}: ${part.name}`}
                aria-label={`${part.label} ${part.code}: ${part.name}`}
                onClick={() => jump(part.id)}
                onMouseEnter={() => probe(part.id)}
                onMouseLeave={unprobe}
              >
                {part.code}
              </button>
            ))}
          </div>
          <label class="k-f sb-paste">
            <span>Symbol code: type or paste one, 20 digits or 15 letters</span>
            <input
              class="k-in"
              aria-label="Symbol code"
              value={text}
              maxLength={40}
              spellcheck={false}
              autocomplete="off"
              aria-invalid={!!problem}
              onInput={(event) => typed(event.currentTarget.value)}
            />
          </label>
          {problem && (
            <p class="sb-issue bad" role="alert">
              {problem}
            </p>
          )}
          {!problem && fromLetters && (
            <p class="sb-issue">
              Read from the letter code. As numbers it is <code>{sidc}</code>.
            </p>
          )}
          {x.issues.map((issue) => (
            <p key={issue.message} class={`sb-issue${issue.level === 'error' ? ' bad' : ''}`}>
              {issue.message}
            </p>
          ))}
          {letter && !fromLetters && (
            <p class="t-sidc sb-letter">
              {letter.exact ? 'Older letter form' : 'Nearest older letter form (loses detail)'}{' '}
              <code>{letter.sidc}</code>
            </p>
          )}
          <div class="sb-acts">
            <button
              type="button"
              class="k-btn"
              onClick={() => void copyWithFallback(sidc, 'Code copied')}
            >
              <Icon name="copy" size={16} />
              Copy code
            </button>
            <button type="button" class="k-btn" onClick={() => void download('svg')}>
              <Icon name="down" size={16} />
              SVG
            </button>
            <button type="button" class="k-btn" onClick={() => void download('png')}>
              <Icon name="down" size={16} />
              PNG
            </button>
            <button
              type="button"
              class="k-btn"
              onClick={() => void copyWithFallback(picture(), 'SVG copied')}
            >
              Copy SVG
            </button>
            <button type="button" class="k-btn" onClick={() => void copyPng()}>
              Copy PNG
            </button>
          </div>
        </div>
        <div class="sb-right">
          <div class="sb-std">
            <span class="k-flab">Standard</span>
            <Seg
              label="Standard"
              options={STANDARDS}
              value={standard}
              onChange={(value) => setSymbolStandard(value)}
            />
          </div>
          <div class="sb-rows" ref={rows}>
            {x.parts.map((part) => (
              <div
                key={part.id}
                class="sb-row"
                data-part={part.id}
                style={{ '--c': PART_COLOURS[part.id] }}
                onMouseEnter={() => probe(part.id)}
                onMouseLeave={unprobe}
                onFocusCapture={() => probe(part.id)}
              >
                <div class="sb-rh">
                  <code>{part.code}</code>
                  <b>{part.plain}</b>
                  <span class="k-mut">
                    {part.label} · {digitsLabel(part).toLowerCase()}
                  </span>
                </div>
                <PartControl sidc={sidc} part={part} change={change} />
                <p class="sb-mean">
                  <b>{part.name}.</b> {part.meaning} <span>{part.shows}</span>
                </p>
              </div>
            ))}
            {!table && <p class="k-note">Loading the names of every symbol…</p>}
          </div>
        </div>
      </div>
      <div class="k-df">
        {unit && isUnit(unit) && (
          <button
            type="button"
            class="k-btn"
            onClick={() => {
              close();
              placeSymbol(sidc);
            }}
          >
            Place a new one
          </button>
        )}
        {unit && isUnit(unit) ? (
          <button
            type="button"
            class="k-btn primary"
            disabled={unit.sidc === sidc}
            onClick={() => {
              edit((b) => updateUnit(b, unit.id, { sidc }));
              close();
            }}
          >
            Apply to the unit
          </button>
        ) : (
          <button
            type="button"
            class="k-btn primary"
            onClick={() => {
              close();
              placeSymbol(sidc);
            }}
          >
            Use on the map
          </button>
        )}
      </div>
    </>
  );
}

registerDialog<SymbolBuilderProps | undefined>({
  id: 'symbol-builder',
  title: 'Symbol builder',
  wide: true,
  render: (props, close) => <BuilderDialog props={props ?? {}} close={close} />,
});

registerCommand({
  id: 'symbols.builder',
  title: 'Symbol builder: explain a symbol code',
  group: 'Tools',
  icon: 'key',
  when: canEdit,
  run() {
    const chosen =
      selection.value.length === 1 ? findItem(board.value, selection.value[0]!) : undefined;
    void showDialog(
      'symbol-builder',
      chosen && isUnit(chosen)
        ? { sidc: chosen.sidc, unitId: chosen.id }
        : { sidc: placing.value.sidc },
    );
  },
});

registerCommand({
  id: 'symbols.standard',
  title: 'Switch symbol standard: APP-6 or MIL-STD-2525',
  group: 'View',
  run() {
    const next = symbolStandard.value === 'APP6' ? '2525' : 'APP6';
    setSymbolStandard(next);
    toast(next === 'APP6' ? 'Symbols follow APP-6' : 'Symbols follow MIL-STD-2525');
  },
});
