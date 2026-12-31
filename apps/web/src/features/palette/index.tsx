// The command palette: every command in the app, searchable, on Cmd/Ctrl+K.

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { Command } from '../../app/commands.js';
import { commands, registerCommand, runCommand, shortcutLabel } from '../../app/commands.js';
import { Icon, openDialog } from '../../ui/index.js';

/** Commands matching a query: every word must appear in the title or group. Best first. */
export function filterCommands(list: readonly Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const scored: { cmd: Command; score: number }[] = [];
  for (const cmd of list) {
    if (cmd.palette === false || cmd.id === 'app.palette') continue;
    if (cmd.when && !cmd.when()) continue;
    const title = cmd.title.toLowerCase();
    const hay = `${title} ${cmd.group.toLowerCase()}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const first = words[0];
    const score = !first ? 0 : title.startsWith(first) ? 0 : title.includes(first) ? 1 : 2;
    scored.push({ cmd, score });
  }
  return scored.sort((a, b) => a.score - b.score).map((s) => s.cmd);
}

function Palette({ close }: { close: () => void }): JSX.Element {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const list = filterCommands(commands(), query);
  const index = Math.min(at, Math.max(0, list.length - 1));
  const choose = (cmd: Command | undefined): void => {
    if (!cmd) return;
    close();
    runCommand(cmd.id);
  };
  return (
    <div class="t-pal2">
      <label class="k-search t-palq">
        <Icon name="search" />
        <input
          data-autofocus
          role="combobox"
          aria-expanded="true"
          aria-controls="t-palette-list"
          aria-activedescendant={list[index] ? `t-cmd-${list[index].id}` : undefined}
          aria-label="Search commands"
          placeholder="Type a command"
          autocomplete="off"
          spellcheck={false}
          value={query}
          onInput={(event) => {
            setQuery(event.currentTarget.value);
            setAt(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setAt((index + step + list.length) % Math.max(1, list.length));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              choose(list[index]);
            }
          }}
        />
      </label>
      <div class="t-pall" id="t-palette-list" role="listbox" aria-label="Commands">
        {list.map((cmd, i) => (
          <button
            type="button"
            class="k-mi"
            role="option"
            tabIndex={-1}
            id={`t-cmd-${cmd.id}`}
            key={cmd.id}
            aria-selected={i === index}
            ref={(el) => {
              if (el && i === index) el.scrollIntoView({ block: 'nearest' });
            }}
            onClick={() => choose(cmd)}
          >
            {cmd.icon ? <Icon name={cmd.icon} /> : <span class="t-noic" />}
            <span>{cmd.title}</span>
            <span class="r">{shortcutLabel(cmd.shortcut) || cmd.group}</span>
          </button>
        ))}
        {!list.length && <div class="k-lab">No command matches.</div>}
      </div>
    </div>
  );
}

registerCommand({
  id: 'app.palette',
  title: 'Commands…',
  group: 'App',
  icon: 'command',
  shortcut: 'Mod+K',
  inFields: true,
  run: () => void openDialog((close) => <Palette close={close} />, { label: 'Commands' }),
});
