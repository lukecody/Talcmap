// The graphics palette: every tactical graphic, grouped and searchable, each with a small drawing
// and a line of plain English. It shows at the side while the Graphics tool is choosing (a sheet
// from the bottom on a phone) and gets out of the way once a graphic is picked.

import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { TacticalGraphic } from '@talcmap/core';
import { TACTICAL_GRAPHICS, TACTICAL_GROUPS, graphicSidc, tacticalGraphic } from '@talcmap/core';
import { setSetting, setting } from '../../state/settings.js';
import { symbolSvg } from '../../state/symbols.js';
import { setTool } from '../../tools/registry.js';
import { Icon, Markup } from '../../ui/index.js';
import { thumbnail } from './thumb.js';

/** The type the Graphics tool draws. */
export const drawType = signal('phase-line');

/** True while the palette is open for choosing. */
export const picking = signal(false);

const query = signal('');

/** The graphics offered first, before any have been used. */
export const COMMON_GRAPHICS: readonly string[] = [
  'phase-line',
  'boundary',
  'objective',
  'axis-main',
  'named-area-of-interest',
  'target-area-of-interest',
  'engagement-area',
  'support-by-fire',
  'task-block',
  'range-ring',
];

const RECENT_KEY = 'graphics.recent';
const RECENT_MAX = 8;

/** The types drawn most recently, newest first. */
export function recentGraphics(): string[] {
  const saved = setting<string>(RECENT_KEY).value;
  return typeof saved === 'string' && saved
    ? saved.split(',').filter((type) => tacticalGraphic(type))
    : [];
}

/** Notes that a type has just been drawn. */
export function rememberGraphic(type: string): void {
  const next = [type, ...recentGraphics().filter((t) => t !== type)].slice(0, RECENT_MAX);
  setSetting(RECENT_KEY, next.join(','));
}

const groupName = (id: string): string => TACTICAL_GROUPS.find((g) => g.id === id)?.name ?? '';

/**
 * The graphics that match what was typed, best first. Every word must appear somewhere: in the
 * name, the abbreviation, the other terms people use, the group or the description.
 */
export function searchGraphics(text: string): TacticalGraphic[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...TACTICAL_GRAPHICS];
  const scored: { row: TacticalGraphic; score: number }[] = [];
  for (const row of TACTICAL_GRAPHICS) {
    const name = row.name.toLowerCase();
    const terms = `${row.prefix ?? ''} ${row.also ?? ''} ${row.type.replace(/-/g, ' ')}`
      .toLowerCase()
      .trim();
    const rest = `${groupName(row.group)} ${row.description} ${row.d}`.toLowerCase();
    let score = 0;
    let all = true;
    for (const w of words) {
      if (name.startsWith(w)) score += 0;
      else if (terms.split(/\s+/).includes(w)) score += 1;
      else if (name.includes(w)) score += 2;
      else if (terms.includes(w)) score += 3;
      else if (rest.includes(w)) score += 6;
      else {
        all = false;
        break;
      }
    }
    if (all) scored.push({ row, score });
  }
  return scored.sort((a, b) => a.score - b.score).map((s) => s.row);
}

/** Chooses a type and gets the palette out of the way, ready to draw. */
export function pickGraphic(type: string): void {
  drawType.value = type;
  query.value = '';
  picking.value = false;
  setTool('graphics');
}

/** Opens the palette. */
export function openPalette(): void {
  setTool('graphics');
  picking.value = true;
}

function thumbOf(row: TacticalGraphic, width: number): string {
  if (row.rule === 'point') {
    const sidc = graphicSidc(row.type);
    return sidc ? symbolSvg(sidc, width * 0.5) : '';
  }
  return thumbnail(row, width);
}

function Entry({ row }: { row: TacticalGraphic }): JSX.Element {
  return (
    <button
      type="button"
      class="g-item"
      data-graphic={row.type}
      aria-pressed={drawType.value === row.type}
      onClick={() => pickGraphic(row.type)}
    >
      <Markup svg={thumbOf(row, 72)} class="g-thumb" />
      <span class="g-words">
        <b>{row.name}</b>
        <small>{row.description}</small>
      </span>
    </button>
  );
}

function Chip({ type }: { type: string }): JSX.Element | null {
  const row = tacticalGraphic(type);
  if (!row) return null;
  return (
    <button
      type="button"
      class="g-chip"
      data-graphic={row.type}
      title={row.name}
      aria-label={row.name}
      aria-pressed={drawType.value === row.type}
      onClick={() => pickGraphic(row.type)}
    >
      <Markup svg={thumbOf(row, 60)} class="g-thumb" />
      <span>{row.prefix?.trim() || row.name}</span>
    </button>
  );
}

/** Moves the keyboard focus through the entries with the arrow keys. */
function onListKey(event: KeyboardEvent & { currentTarget: HTMLElement }): void {
  const down = event.key === 'ArrowDown';
  const up = event.key === 'ArrowUp';
  if (!down && !up && event.key !== 'Home' && event.key !== 'End') return;
  const root = event.currentTarget;
  const items = [...root.querySelectorAll<HTMLElement>('.g-item, .g-chip')];
  if (!items.length) return;
  const at = items.indexOf(document.activeElement as HTMLElement);
  let next: number;
  if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = items.length - 1;
  else if (at < 0) next = down ? 0 : items.length - 1;
  else next = Math.max(0, Math.min(items.length - 1, at + (down ? 1 : -1)));
  if (up && at === 0) {
    root.querySelector<HTMLElement>('.g-q input')?.focus();
  } else items[next]?.focus();
  event.preventDefault();
  event.stopPropagation();
}

/** The palette panel. */
export function PalettePanel(): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Put the cursor in the search box where there is a keyboard; a phone would only pop its own.
    if (typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches) {
      input.current?.focus({ preventScroll: true });
    }
  }, []);
  const text = query.value;
  const found = text.trim() ? searchGraphics(text) : null;
  const recent = recentGraphics();
  const quick = [...recent, ...COMMON_GRAPHICS.filter((t) => !recent.includes(t))].slice(0, 10);
  return (
    <div class="g-pal" onKeyDown={onListKey}>
      <div class="k-ph">
        <span class="t-kind">Graphics</span>
        <span class="k-push" />
        <button
          type="button"
          class="k-mini"
          title="Close (Esc)"
          aria-label="Close"
          onClick={() => {
            picking.value = false;
          }}
        >
          <Icon name="x" size={16} />
        </button>
      </div>
      <label class="k-search g-q">
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          aria-label="Search graphics"
          placeholder="Search: phase line, NAI, block…"
          autocomplete="off"
          spellcheck={false}
          value={text}
          onInput={(event) => {
            query.value = event.currentTarget.value;
            if (body.current) body.current.scrollTop = 0;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && found?.[0]) {
              event.preventDefault();
              pickGraphic(found[0].type);
            }
          }}
        />
      </label>
      {!found && (
        <nav class="g-jump" aria-label="Groups">
          {TACTICAL_GROUPS.map((group) => (
            <button
              type="button"
              key={group.id}
              onClick={() =>
                body.current
                  ?.querySelector(`[data-group="${group.id}"]`)
                  ?.scrollIntoView({ block: 'start' })
              }
            >
              {group.name}
            </button>
          ))}
        </nav>
      )}
      <div class="g-body" ref={body}>
        {found ? (
          found.length ? (
            <div class="g-list" role="group" aria-label="Results">
              {found.map((row) => (
                <Entry row={row} key={row.type} />
              ))}
            </div>
          ) : (
            <p class="k-note">Nothing matches. Try the name or the abbreviation.</p>
          )
        ) : (
          <>
            <h4 class="g-h">{recent.length ? 'Recent and common' : 'Common'}</h4>
            <div class="g-chips">
              {quick.map((type) => (
                <Chip type={type} key={type} />
              ))}
            </div>
            {TACTICAL_GROUPS.map((group) => (
              <section key={group.id} data-group={group.id}>
                <h4 class="g-h">{group.name}</h4>
                <div class="g-list" role="group" aria-label={group.name}>
                  {TACTICAL_GRAPHICS.filter((row) => row.group === group.id).map((row) => (
                    <Entry row={row} key={row.type} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/** Beside the hint while drawing: the way back to the palette. */
export function ChangeButton(): JSX.Element {
  return (
    <button
      type="button"
      class="t-hbtn"
      onClick={() => {
        picking.value = true;
      }}
    >
      Change
    </button>
  );
}
