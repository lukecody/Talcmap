// The desktop app's menu bar, built from the command registry: every command with a place in
// the layout below goes there, and any other command lands in the menu for its group, so a
// feature added later appears with no change here. The shell (menu.rs) makes the menus real.
//
// `buildMenu` is pure; `startMenu` keeps the real menu in step with the app.

import { effect, signal } from '@preact/signals';
import type { Command } from '../../app/commands.js';
import {
  commandEnabled,
  commands,
  commandsVersion,
  isTyping,
  matchesShortcut,
  runCommand,
} from '../../app/commands.js';
import type { RecentFile } from '../../platform/index.js';
import type { Bridge } from '../../platform/tauri.js';
import { layerOpen } from '../../ui/layer.js';

/** One entry of a native menu. The shell reads the same shape (menu.rs). */
export type MenuNode =
  | { kind: 'item'; id: string; label: string; accelerator?: string; enabled: boolean }
  | { kind: 'separator' }
  | { kind: 'native'; role: string; label?: string }
  | { kind: 'submenu'; label: string; role?: string; items: MenuNode[] };

/** A command as the menu needs it. */
export interface MenuCommand {
  id: string;
  title: string;
  group: string;
  shortcut?: string | readonly string[] | undefined;
  /** False for pure key bindings, which get no menu item. */
  palette?: boolean | undefined;
  enabled: boolean;
}

/** What the menu is built from. */
export interface MenuInput {
  commands: readonly MenuCommand[];
  /** True on macOS, which has an app menu and its own conventions. */
  mac: boolean;
  /** Files for File > Open Recent, newest first. */
  recent: readonly RecentFile[];
}

/** Prefix of the ids of Open Recent's items: `recent:0`, `recent:1`... and `recent:clear`. */
export const RECENT = 'recent:';

// Where commands go. An id places that command; `-` is a separator; `@role` is one of the
// system's own items; `*Group` takes every command of that group not placed by id anywhere;
// `*` takes the commands of every group no menu names; `>recent` and `>export` are submenus.
const MAC_APP = [
  'app.about',
  '-',
  'app.settings',
  'app.check-updates',
  '-',
  '@services',
  '-',
  '@hide',
  '@hide-others',
  '@show-all',
  '-',
  'app.quit',
];
const FILE = [
  'board.new',
  'board.open-file',
  '>recent',
  '-',
  'file.save',
  'file.save-as',
  'file.reveal',
  '-',
  'export.open',
  '>export',
  'share.copy-link',
  '-',
  'board.home',
];
const FILE_END_MAC = ['-', '@close-window'];
const FILE_END_OTHER = ['-', 'app.settings', '-', 'app.quit'];
const EDIT = [
  'edit.undo',
  'edit.redo',
  '-',
  '@cut',
  '@copy',
  '@paste',
  '@select-all',
  '-',
  'edit.delete',
  'edit.duplicate',
  '*Edit',
];
const VIEW = ['*View', '-', '@fullscreen'];
const BOARD = ['board.details', '*Board', '-', '*Phases', '-', '*Talcs', '-', '*'];
const TOOLS = ['*Tools'];
const WINDOW_MAC = ['@minimize', '@maximize', '-', '@bring-all-to-front'];
const WINDOW_OTHER = ['@minimize', '@maximize', '-', '@close-window'];
const HELP_MAC = ['app.palette', '*App'];
const HELP_OTHER = ['app.palette', '*App', '-', 'app.check-updates', 'app.about'];

/** Groups some menu takes with `*Group`. Commands of any other group go where `*` is. */
const NAMED_GROUPS = ['Edit', 'View', 'Board', 'Phases', 'Talcs', 'Tools', 'App'];

/** Commands that belong to the browser build only. */
const HIDDEN = new Set(['app.install', 'app.update']);

/** Menu wording where it differs from the command's title. */
const LABELS: Record<string, string> = {
  'board.new': 'New Board',
  'board.open-file': 'Open…',
  'board.home': 'All Boards',
  'board.details': 'Name and Details…',
  'export.open': 'Export…',
  'app.settings': 'Settings…',
  'app.palette': 'Find a Command…',
};

/** Shortcuts the system's own menu items use: a command may not take them over. */
const RESERVED = new Set(
  ['C', 'X', 'V', 'A', 'W', 'M', 'H'].map((key) => `CmdOrCtrl+${key}`).concat('Ctrl+CmdOrCtrl+F'),
);

const KEYS: Record<string, string> = {
  plus: 'Plus',
  minus: '-',
  equals: '=',
  space: 'Space',
  enter: 'Enter',
  backspace: 'Backspace',
  delete: 'Delete',
  escape: 'Escape',
  tab: 'Tab',
  arrowleft: 'Left',
  arrowright: 'Right',
  arrowup: 'Up',
  arrowdown: 'Down',
};

/**
 * A command's shortcut as a native accelerator (`Shift+Mod+Z` becomes `Shift+CmdOrCtrl+Z`), or
 * undefined when it has none worth binding. Only shortcuts with `Mod` are bound: a bare `V` or
 * `Space` in the menu bar would fire while the user types in a field.
 */
export function accelerator(shortcut: string | readonly string[] | undefined): string | undefined {
  const list = typeof shortcut === 'string' ? [shortcut] : (shortcut ?? []);
  for (const one of list) {
    const parts = one.split('+').map((p) => p.trim());
    const key = parts.pop() ?? '';
    const mods = parts.map((p) => p.toLowerCase());
    if (!mods.includes('mod') || !key) continue;
    const name = KEYS[key.toLowerCase()] ?? (key.length === 1 ? key.toUpperCase() : key);
    return [
      ...(mods.includes('shift') ? ['Shift'] : []),
      ...(mods.includes('alt') ? ['Alt'] : []),
      'CmdOrCtrl',
      name,
    ].join('+');
  }
  return undefined;
}

/** Drops separators at the ends and runs of them, and submenus with nothing in them. */
function tidy(nodes: MenuNode[]): MenuNode[] {
  const out: MenuNode[] = [];
  for (const node of nodes) {
    if (node.kind === 'submenu' && !node.items.length) continue;
    if (node.kind === 'separator' && (!out.length || out.at(-1)?.kind === 'separator')) continue;
    out.push(node);
  }
  while (out.at(-1)?.kind === 'separator') out.pop();
  return out;
}

/** Builds the menu bar: the top-level menus, left to right. */
export function buildMenu(input: MenuInput): MenuNode[] {
  const { mac } = input;
  const usable = input.commands.filter((c) => c.palette !== false && !HIDDEN.has(c.id));
  const byId = new Map(usable.map((c) => [c.id, c]));
  const layouts = [
    ...(mac ? [MAC_APP] : []),
    [...FILE, ...(mac ? FILE_END_MAC : FILE_END_OTHER)],
    EDIT,
    VIEW,
    BOARD,
    TOOLS,
    mac ? HELP_MAC : HELP_OTHER,
  ];
  const placed = new Set(layouts.flat().filter((token) => byId.has(token)));
  const isExport = (c: MenuCommand): boolean =>
    c.id.startsWith('export.') && c.id !== 'export.open';
  const taken = new Set<string>(RESERVED);

  const item = (c: MenuCommand, label?: string): MenuNode => {
    const node: MenuNode = {
      kind: 'item',
      id: c.id,
      label: label ?? LABELS[c.id] ?? c.title,
      enabled: c.enabled,
    };
    const keys = accelerator(c.shortcut);
    if (keys && !taken.has(keys)) {
      taken.add(keys);
      node.accelerator = keys;
    }
    return node;
  };
  const group = (name: string | null): MenuNode[] =>
    usable
      .filter((c) => !placed.has(c.id) && !isExport(c))
      .filter((c) => (name === null ? !NAMED_GROUPS.includes(c.group) : c.group === name))
      .map((c) => item(c));

  const fill = (layout: readonly string[]): MenuNode[] =>
    tidy(
      layout.flatMap((token): MenuNode[] => {
        if (token === '-') return [{ kind: 'separator' }];
        if (token.startsWith('@')) return [{ kind: 'native', role: token.slice(1) }];
        if (token === '*') return group(null);
        if (token.startsWith('*')) return group(token.slice(1));
        if (token === '>recent') {
          const files = input.recent.map((file, i): MenuNode => ({
            kind: 'item',
            id: `${RECENT}${i}`,
            label: file.name,
            enabled: true,
          }));
          return [
            {
              kind: 'submenu',
              label: 'Open Recent',
              items: [
                ...files,
                { kind: 'separator' },
                {
                  kind: 'item',
                  id: `${RECENT}clear`,
                  label: 'Clear Menu',
                  enabled: !!files.length,
                },
              ],
            },
          ];
        }
        if (token === '>export') {
          const formats = usable
            .filter(isExport)
            .map((c) => item(c, c.title.replace(/^Export:\s*/, '')));
          return [{ kind: 'submenu', label: 'Export As', items: formats }];
        }
        const c = byId.get(token);
        return c ? [item(c)] : [];
      }),
    );

  const menu = (label: string, layout: readonly string[], role?: string): MenuNode => {
    const node: MenuNode = { kind: 'submenu', label, items: fill(layout) };
    if (role) node.role = role;
    return node;
  };
  // The app menu and File are filled first, so they get first call on a shortcut.
  const bar = [
    ...(mac ? [menu('Talcmap', MAC_APP)] : []),
    menu('File', [...FILE, ...(mac ? FILE_END_MAC : FILE_END_OTHER)]),
    menu('Edit', EDIT),
    menu('View', VIEW),
    menu('Board', BOARD),
    menu('Tools', TOOLS),
    menu('Window', mac ? WINDOW_MAC : WINDOW_OTHER, 'window'),
    menu('Help', mac ? HELP_MAC : HELP_OTHER, 'help'),
  ];
  return bar.filter((node) => node.kind === 'submenu' && node.items.length > 0);
}

/** Every command item in a menu, by id. */
export function menuItems(nodes: readonly MenuNode[]): Map<string, MenuNode & { kind: 'item' }> {
  const found = new Map<string, MenuNode & { kind: 'item' }>();
  const walk = (list: readonly MenuNode[]): void => {
    for (const node of list) {
      if (node.kind === 'item') found.set(node.id, node);
      else if (node.kind === 'submenu') walk(node.items);
    }
  };
  walk(nodes);
  return found;
}

// ---------- keeping the real menu in step ----------

/** How long a key press and a menu event for the same command count as one, in milliseconds. */
const SAME_PRESS_MS = 400;

const typing = signal(false);
const TEXT_UNDO: Record<string, string> = { 'edit.undo': 'undo', 'edit.redo': 'redo' };

function typingNow(): boolean {
  const el = document.activeElement;
  return (
    el instanceof HTMLElement &&
    (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)
  );
}

/** Whether a command's menu item is live now. */
function live(cmd: Command): boolean {
  // In a text field, Undo and Redo belong to the field.
  if (cmd.id in TEXT_UNDO && typing.value) return true;
  // A dialog or menu has the keyboard: only commands that work in fields may run.
  if (layerOpen.value && !cmd.inFields) return false;
  return commandEnabled(cmd.id);
}

/** What the menu's own items do: Open Recent's entries are not commands. */
export interface MenuActions {
  /** The recent files to list. Read inside an effect, so a signal's value keeps it current. */
  recent(): readonly RecentFile[];
  /** Opens the recent file at an index. */
  openRecent(index: number): void;
  /** Empties the recent list. */
  clearRecent(): void;
}

/** A running menu bar. */
export interface DesktopMenu {
  /** How many command items the shell built the last time. */
  count(): number;
  /** Resolves once the menu bar matches the app. */
  settled(): Promise<void>;
  /** Stops keeping it in step. */
  stop(): void;
}

/** Builds the menu bar and keeps it matching the command registry from then on. */
export async function startMenu(
  bridge: Bridge,
  mac: boolean,
  actions: MenuActions,
): Promise<DesktopMenu> {
  let shape = '';
  let states = new Map<string, boolean>();
  let current: MenuNode[] = [];
  let count = 0;
  let wanted: MenuNode[] | null = null;
  let sending: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const send = async (nodes: MenuNode[]): Promise<void> => {
    const items = menuItems(nodes);
    // The menu's shape: everything but which items are enabled.
    const nextShape = JSON.stringify(nodes, (key, value: unknown) =>
      key === 'enabled' ? undefined : value,
    );
    if (nextShape !== shape) {
      count = await bridge.invoke<number>('menu_set', { menus: nodes });
      shape = nextShape;
    } else {
      const changed: Record<string, boolean> = {};
      for (const [id, node] of items)
        if (states.get(id) !== node.enabled) changed[id] = node.enabled;
      if (Object.keys(changed).length) await bridge.invoke('menu_update', { enabled: changed });
    }
    states = new Map([...items].map(([id, node]) => [id, node.enabled]));
    current = nodes;
  };
  const flush = (): Promise<void> => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const nodes = wanted;
    wanted = null;
    if (nodes) sending = sending.then(() => send(nodes)).catch(() => undefined);
    return sending;
  };

  const stopEffect = effect(() => {
    void commandsVersion.value;
    wanted = buildMenu({
      mac,
      recent: actions.recent(),
      commands: commands().map((cmd) => ({
        id: cmd.id,
        title: cmd.title,
        group: cmd.group,
        shortcut: cmd.shortcut,
        palette: cmd.palette,
        enabled: live(cmd),
      })),
    });
    // Many signals change together (opening a board, say): one update covers them.
    timer ??= setTimeout(() => void flush(), 30);
  });

  // A shortcut can reach the app twice: as a key press in the page and as the menu's own
  // accelerator. Whichever comes first wins; the other is dropped.
  const keyAt = new Map<string, number>();
  const menuAt = new Map<string, number>();
  const recently = (times: Map<string, number>, id: string): boolean =>
    performance.now() - (times.get(id) ?? -Infinity) < SAME_PRESS_MS;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!event.metaKey && !event.ctrlKey) return;
    for (const [id, node] of menuItems(current)) {
      if (!node.accelerator) continue;
      const cmd = commands().find((c) => c.id === id);
      const list = typeof cmd?.shortcut === 'string' ? [cmd.shortcut] : (cmd?.shortcut ?? []);
      if (!cmd || !list.some((s) => matchesShortcut(event, s))) continue;
      if (recently(menuAt, id)) {
        // The menu already ran it.
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const inField = isTyping(event);
      // The page deals with this press itself when its key handler will run the command, or
      // when the field does its own undo. Otherwise the menu's event is the one that counts.
      const pageHandles = id in TEXT_UNDO ? true : cmd.inFields || !(inField || layerOpen.peek());
      if (pageHandles) keyAt.set(id, performance.now());
      return;
    }
  };
  window.addEventListener('keydown', onKeyDown, true);
  const onFocus = (): void => {
    typing.value = typingNow();
  };
  document.addEventListener('focusin', onFocus);
  document.addEventListener('focusout', onFocus);

  const unlisten = await bridge.listen<string>('talcmap:menu', (id) => {
    if (id.startsWith(RECENT)) {
      const which = id.slice(RECENT.length);
      if (which === 'clear') actions.clearRecent();
      else actions.openRecent(Number(which));
      return;
    }
    if (recently(keyAt, id)) return;
    menuAt.set(id, performance.now());
    const textCommand = TEXT_UNDO[id];
    if (textCommand && typingNow()) {
      // Undo and Redo in a text field act on the text, as the system's own items would.
      document.execCommand(textCommand);
      return;
    }
    runCommand(id);
  });

  await flush();
  return {
    count: () => count,
    settled: () => flush(),
    stop() {
      stopEffect();
      unlisten();
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onFocus);
    },
  };
}
