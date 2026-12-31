// The command table. Every action in the app is a command: the keyboard shortcuts, the menus, the
// header buttons and the command palette are all driven from this one list, and the desktop app
// will build its native menu bar from it.

import { signal } from '@preact/signals';

/** One action the user can take. */
export interface Command {
  /** Unique id, `area.action`: `edit.undo`, `tool.unit`, `export.open`. */
  id: string;
  /** What it does, as shown in menus and the palette. */
  title: string;
  /** Heading it is listed under: `Tools`, `Edit`, `View`, `Phases`, `Board`, `File`. */
  group: string;
  /**
   * Keyboard shortcut, or several. Written as `V`, `Mod+Z`, `Shift+Mod+Z`, `ArrowRight`, `/`,
   * `Plus`, `Minus`, `Space`. `Mod` is Command on a Mac and Control elsewhere.
   */
  shortcut?: string | readonly string[];
  /** Icon name. */
  icon?: string;
  /** Enabled-when: the command is offered and runs only while this returns true. */
  when?: () => boolean;
  /** Does it. */
  run: () => void | Promise<void>;
  /** Set false to leave it out of the command palette (pure key bindings). */
  palette?: boolean;
  /** Set true for shortcuts that should work while typing in a field (the palette itself). */
  inFields?: boolean;
}

const table = new Map<string, Command>();

/** Bumped whenever a command is registered, so lists of commands can re-render. */
export const commandsVersion = signal(0);

/** Adds a command, or replaces the one with the same id. */
export function registerCommand(command: Command): void {
  table.set(command.id, command);
  commandsVersion.value++;
}

/** Every command, in the order they were registered. */
export function commands(): Command[] {
  return [...table.values()];
}

/** The command with an id, or undefined. */
export function command(id: string): Command | undefined {
  return table.get(id);
}

/** True when a command exists and its `when` allows it now. */
export function commandEnabled(id: string): boolean {
  const cmd = table.get(id);
  return !!cmd && (cmd.when ? cmd.when() : true);
}

/** Runs a command if it is enabled. Returns whether it ran. */
export function runCommand(id: string): boolean {
  const cmd = table.get(id);
  if (!cmd || (cmd.when && !cmd.when())) return false;
  void Promise.resolve(cmd.run()).catch((error: unknown) => {
    console.error(`Command ${id} failed`, error);
  });
  return true;
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const KEY_NAMES: Record<string, string> = { plus: '+', minus: '-', space: ' ', equals: '=' };
const KEY_LABELS: Record<string, string> = {
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
  backspace: '⌫',
  delete: 'Del',
  escape: 'Esc',
  enter: '↵',
  plus: '+',
  minus: '−',
  space: 'Space',
};

interface Parsed {
  mod: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

function parse(shortcut: string): Parsed {
  const parts = shortcut.split('+').map((p) => p.trim().toLowerCase());
  const key = parts.pop() ?? '';
  return {
    mod: parts.includes('mod'),
    shift: parts.includes('shift'),
    alt: parts.includes('alt'),
    key: KEY_NAMES[key] ?? key,
  };
}

/** True when a key event is the given shortcut. */
export function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const want = parse(shortcut);
  const mod = event.metaKey || event.ctrlKey;
  if (want.mod !== mod || want.alt !== event.altKey) return false;
  // Shift only tells shortcuts apart when a modifier is held: "V" must still work with caps lock.
  if (want.mod && want.shift !== event.shiftKey) return false;
  return event.key.toLowerCase() === want.key;
}

/** A shortcut as the user reads it: `⌘Z` on a Mac, `Ctrl+Z` elsewhere. */
export function shortcutLabel(shortcut: string | readonly string[] | undefined): string {
  const first = typeof shortcut === 'string' ? shortcut : shortcut?.[0];
  if (!first) return '';
  const parts = first.split('+').map((p) => p.trim());
  const key = parts.pop() ?? '';
  const name = KEY_LABELS[key.toLowerCase()] ?? (key.length === 1 ? key.toUpperCase() : key);
  const mods = parts.map((p) => {
    const m = p.toLowerCase();
    if (m === 'mod') return IS_MAC ? '⌘' : 'Ctrl';
    if (m === 'shift') return IS_MAC ? '⇧' : 'Shift';
    if (m === 'alt') return IS_MAC ? '⌥' : 'Alt';
    return p;
  });
  return IS_MAC ? mods.join('') + name : [...mods, name].join('+');
}

/** True when the event comes from somewhere the user types text. */
export function isTyping(event: Event): boolean {
  const el = event.target as HTMLElement | null;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
}

/**
 * Finds and runs the command bound to a key event. Returns true when one ran (the caller should
 * then prevent the default action). `typing` limits it to commands marked `inFields`.
 */
export function runShortcut(event: KeyboardEvent, typing = isTyping(event)): boolean {
  for (const cmd of table.values()) {
    if (!cmd.shortcut || (typing && !cmd.inFields)) continue;
    const list = typeof cmd.shortcut === 'string' ? [cmd.shortcut] : cmd.shortcut;
    if (!list.some((s) => matchesShortcut(event, s))) continue;
    if (cmd.when && !cmd.when()) continue;
    return runCommand(cmd.id);
  }
  return false;
}
