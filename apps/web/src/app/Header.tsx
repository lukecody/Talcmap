// The editor's header: board title, search, and the buttons features registered.

import type { ComponentChildren, JSX } from 'preact';
import { useRef } from 'preact/hooks';
import { board } from '../state/board.js';
import { brief, canEdit, sideOpen, viewOnly } from '../state/ui.js';
import { APP_NAME, LOGO } from '../ui/brand.js';
import { Icon } from '../ui/Icon.js';
import { MenuItem } from '../ui/controls.js';
import { closeMenus, openMenu } from '../ui/layer.js';
import { command, commandEnabled, commandsVersion, runCommand, shortcutLabel } from './commands.js';
import type { SearchResult } from './search.js';
import { runSearch } from './search.js';
import { headerActionList, slotsVersion } from './slots.js';

const hints: Record<string, string> = {
  'key.open': 'Explain map symbols',
  'brief.toggle': 'Present phases',
  'share.copy-link': 'Share a board snapshot',
  'export.open': 'Save in another format',
};

let focusSearch: (() => void) | null = null;

/** Puts the cursor in the search box, if it is on screen. */
export function focusSearchBox(): void {
  focusSearch?.();
}

function Search(): JSX.Element {
  const box = useRef<HTMLLabelElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef<Promise<SearchResult[]>>(Promise.resolve([]));
  const run = useRef(0);
  focusSearch = () => input.current?.focus();

  const show = async (): Promise<void> => {
    const query = input.current?.value ?? '';
    const id = ++run.current;
    latest.current = runSearch(query);
    const list = await latest.current;
    if (id !== run.current || !box.current || document.activeElement !== input.current) return;
    if (!query.trim()) {
      closeMenus();
      return;
    }
    const pick = (result: SearchResult, close: () => void): void => {
      close();
      input.current?.blur();
      result.run();
    };
    openMenu(
      box.current,
      (close) =>
        list.length ? (
          list.map((result, i) => (
            <MenuItem
              key={i}
              class="t-res"
              {...(result.lead ? { lead: result.lead } : { icon: result.icon ?? 'search' })}
              label={
                <span>
                  <b>{result.label}</b>
                  <small>{result.detail}</small>
                </span>
              }
              onSelect={() => pick(result, close)}
            />
          ))
        ) : (
          <div class="k-lab t-none">
            Nothing found. Try a place (Millbrook), a unit (2 Pl), a grid ref (4530 3370) or
            describe a symbol (enemy tank platoon).
          </div>
        ),
      { label: 'Search results', matchWidth: true, minWidth: 300, takeFocus: false },
    );
  };

  return (
    <label class="k-search t-search" ref={box}>
      <Icon name="search" />
      <input
        ref={input}
        placeholder="Place, unit or grid ref"
        aria-label="Find a place, unit or grid reference"
        autocomplete="off"
        spellcheck={false}
        onInput={() => void show()}
        onFocus={() => {
          if (input.current?.value) void show();
        }}
        onBlur={() => {
          // Let a click on a result land before the list goes.
          setTimeout(() => {
            if (
              document.activeElement !== input.current &&
              !document.activeElement?.closest('.k-pop')
            ) {
              closeMenus();
            }
          }, 120);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            const id = ++run.current;
            void latest.current.then(([first]) => {
              if (first && id === run.current && document.activeElement === input.current) {
                closeMenus();
                input.current?.blur();
                first.run();
              }
            });
          } else if (event.key === 'Escape') {
            event.stopPropagation();
            closeMenus();
            input.current?.blur();
          } else if (event.key === 'ArrowDown') {
            const first = document.querySelector<HTMLElement>('.k-pop .t-res');
            if (first) {
              event.preventDefault();
              first.focus();
            }
          }
        }}
      />
      <span class="k-key">/</span>
    </label>
  );
}

/** Props for {@link Header}. */
export interface HeaderProps {
  /** Show the search box (the editor does; the Talc Pack viewer does not). */
  search?: boolean;
  children?: ComponentChildren;
}

/** The header above the board. */
export function Header({ search = true, children }: HeaderProps): JSX.Element {
  void slotsVersion.value;
  void commandsVersion.value;
  const doc = board.value;
  const viewer = viewOnly.value;
  const inBrief = brief.value;
  return (
    <header class="t-top">
      {children}
      {viewer ? (
        <span class="k-logo t-vlogo" dangerouslySetInnerHTML={{ __html: LOGO }} />
      ) : (
        !inBrief && (
          <button
            type="button"
            class="k-btn icon t-menu"
            aria-label="Talcs and phases"
            aria-expanded={sideOpen.value}
            onClick={() => {
              sideOpen.value = !sideOpen.value;
            }}
          >
            <Icon name="menu" />
          </button>
        )
      )}
      <div
        class="t-ttl"
        data-tip={canEdit() ? 'Double-click to rename' : undefined}
        onDblClick={() => runCommand('board.details')}
      >
        <h1>{doc.title}</h1>
        <small>{viewer ? `${doc.sub ? doc.sub + ' · ' : ''}Made with ${APP_NAME}` : doc.sub}</small>
      </div>
      {search && !inBrief && <Search />}
      {headerActionList().map((action) => {
        const cmd = command(action.command);
        if (!cmd) return null;
        const isBrief = action.command === 'brief.toggle';
        if (inBrief && !viewer && !isBrief) return null;
        if (!inBrief && !commandEnabled(action.command)) return null;
        const label = inBrief && isBrief ? 'Exit brief' : (action.label ?? cmd.title);
        const keys = shortcutLabel(cmd.shortcut);
        const primary = action.primary || (inBrief && isBrief) || (viewer && isBrief);
        return (
          <button
            type="button"
            key={action.command}
            class={`k-btn t-hb${primary ? ' primary' : ''} t-c-${inBrief && isBrief ? 'never' : (action.compact ?? 'never')}`}
            data-command={action.command}
            aria-label={label}
            data-tip={inBrief && isBrief ? 'Return to editing' : (hints[action.command] ?? label)}
            data-key={keys}
            onClick={() => runCommand(action.command)}
          >
            <Icon name={inBrief && isBrief ? 'x' : action.icon} />
            <span class="t-l">{label}</span>
          </button>
        );
      })}
    </header>
  );
}
