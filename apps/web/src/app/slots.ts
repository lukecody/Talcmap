// Where features plug their UI into the shell: dialogs, sections of the side panel, header
// buttons, entries in the board menu, inspectors for item kinds and widgets floating on the
// board. The shell renders whatever is registered and has no list of its own.

import { signal } from '@preact/signals';
import type { ComponentChildren, ComponentType } from 'preact';
import type { Item } from '@talcmap/core';
import { openDialog } from '../ui/layer.js';

/** Bumped whenever anything is registered, so the shell re-renders. */
export const slotsVersion = signal(0);
const bump = (): void => {
  slotsVersion.value++;
};

// ---------- dialogs ----------

/** A dialog a feature provides. */
export interface DialogDef<P = undefined> {
  /** Unique id: `key`, `export`, `settings`. */
  id: string;
  /** Title, also the dialog's accessible name. */
  title: string;
  /** A wider dialog. */
  wide?: boolean;
  /** The dialog's contents. Call `close` when done. */
  render(props: P, close: () => void): ComponentChildren;
}

const dialogs = new Map<string, DialogDef<unknown>>();

/** Adds a dialog, or replaces the one with the same id. */
export function registerDialog<P = undefined>(def: DialogDef<P>): void {
  dialogs.set(def.id, def);
  bump();
}

/** Opens a registered dialog. Returns false when there is none with that id. */
export function showDialog(id: string, props?: unknown): boolean {
  const def = dialogs.get(id);
  if (!def) return false;
  openDialog((close) => def.render(props, close), { label: def.title, wide: def.wide ?? false });
  return true;
}

/** Every registered dialog. */
export function dialogDefs(): DialogDef<unknown>[] {
  return [...dialogs.values()];
}

// ---------- side panel sections ----------

/** A section of the side panel (Talcs, Phases, later ORBAT...). */
export interface SidebarSection {
  /** Unique id. */
  id: string;
  /** Heading. */
  title: string;
  icon?: string;
  /** Position, low first. */
  order: number;
  /** The section's contents. */
  Body: ComponentType;
  /** A small control beside the heading (an add button). */
  Action?: ComponentType;
}

const sections = new Map<string, SidebarSection>();

/** Adds a side panel section, or replaces the one with the same id. */
export function registerSidebarSection(section: SidebarSection): void {
  sections.set(section.id, section);
  bump();
}

/** Every side panel section, in order. */
export function sidebarSections(): SidebarSection[] {
  return [...sections.values()].sort((a, b) => a.order - b.order);
}

// ---------- header buttons and menu entries ----------

/** A button in the editor's header, bound to a command. */
export interface HeaderAction {
  /** Id of the command it runs. Its title is the button's name. */
  command: string;
  /** Icon name. */
  icon: string;
  /** Short label. The command's title when absent. */
  label?: string;
  /** Position, low first. */
  order: number;
  /** Draw it as the main action (dark). */
  primary?: boolean;
  /** When the label gives way to the icon alone: never, on a medium window, or on a narrow one. */
  compact?: 'never' | 'medium' | 'narrow';
}

const headerActions = new Map<string, HeaderAction>();

/** Adds a header button, or replaces the one for the same command. */
export function registerHeaderAction(action: HeaderAction): void {
  headerActions.set(action.command, action);
  bump();
}

/** Every header button, in order. */
export function headerActionList(): HeaderAction[] {
  return [...headerActions.values()].sort((a, b) => a.order - b.order);
}

/** An entry in one of the shell's menus, bound to a command. */
export interface MenuEntry {
  /** Which menu: `board` is the menu under the Talcmap name. */
  menu: string;
  /** Id of the command it runs. */
  command: string;
  /** Position, low first. */
  order: number;
  /** Entries with different groups are separated by a line. */
  group?: string;
}

const menuEntries: MenuEntry[] = [];

/** Adds an entry to a menu. */
export function registerMenuEntry(entry: MenuEntry): void {
  const at = menuEntries.findIndex((e) => e.menu === entry.menu && e.command === entry.command);
  if (at >= 0) menuEntries[at] = entry;
  else menuEntries.push(entry);
  bump();
}

/** The entries of a menu, in order. */
export function menuEntriesOf(menu: string): MenuEntry[] {
  return menuEntries.filter((e) => e.menu === menu).sort((a, b) => a.order - b.order);
}

// ---------- inspectors ----------

/** Props an inspector gets. */
export interface InspectorProps<T extends Item = Item> {
  /** The selected item. */
  item: T;
  /** True in brief mode: show, do not edit. */
  readOnly: boolean;
}

/** The inspector for one kind of item. */
export interface InspectorDef<T extends Item = Item> {
  /** The item kind it edits. */
  kind: string;
  /** The word shown at the top, for example `Unit`. A function when it depends on the item. */
  heading: string | ((item: T) => string);
  /** The panel body. */
  Body: ComponentType<InspectorProps<T>>;
  /** True when the item can be duplicated from the panel. */
  canDuplicate?: boolean;
}

const inspectors = new Map<string, InspectorDef>();

/** Adds the inspector for an item kind, or replaces it. */
export function registerInspector<T extends Item>(def: InspectorDef<T>): void {
  inspectors.set(def.kind, def as unknown as InspectorDef);
  bump();
}

/** The inspector for an item kind, or undefined. */
export function inspectorFor(kind: string): InspectorDef | undefined {
  return inspectors.get(kind);
}

// ---------- widgets on the board ----------

/** Something that floats over the map (a readout, a legend, a timeline). */
export interface BoardWidget {
  /** Unique id. */
  id: string;
  /** Position in the DOM, low first. */
  order?: number;
  /** The widget. Position it with CSS inside the board. */
  Component: ComponentType;
}

const widgets = new Map<string, BoardWidget>();

/** Adds a widget over the map, or replaces the one with the same id. */
export function registerBoardWidget(widget: BoardWidget): void {
  widgets.set(widget.id, widget);
  bump();
}

/** Every board widget, in order. */
export function boardWidgets(): BoardWidget[] {
  return [...widgets.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}
