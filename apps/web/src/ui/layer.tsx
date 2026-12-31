// Dialogs and menus. Both open in the layer above the app, trap or steer keyboard focus while
// open, close on Escape, and hand focus back to whatever opened them.

import { computed, signal } from '@preact/signals';
import type { ComponentChildren, JSX } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

interface LayerEntry {
  id: number;
  kind: 'dialog' | 'menu';
  render: (close: () => void) => ComponentChildren;
  label: string;
  wide: boolean;
  anchor: Element | null;
  align: 'left' | 'right';
  minWidth: number;
  matchWidth: boolean;
  takeFocus: boolean;
  restore: HTMLElement | null;
}

const layers = signal<LayerEntry[]>([]);
let nextId = 1;

/** True while any dialog or menu is open. Global shortcuts stand down. */
export const layerOpen = computed(() => layers.value.length > 0);

function restoreFocus(entry: LayerEntry): void {
  const el = entry.restore;
  if (el && el.isConnected && entry.takeFocus) el.focus({ preventScroll: true });
}

function close(id: number): void {
  const entry = layers.value.find((l) => l.id === id);
  if (!entry) return;
  layers.value = layers.value.filter((l) => l.id !== id);
  restoreFocus(entry);
}

/** Closes the top-most dialog or menu. Returns false when none was open. */
export function closeTopLayer(): boolean {
  const top = layers.value[layers.value.length - 1];
  if (!top) return false;
  close(top.id);
  return true;
}

/** Closes every dialog and menu. */
export function closeAllLayers(): void {
  const first = layers.value[0];
  layers.value = [];
  if (first) restoreFocus(first);
}

function active(): HTMLElement | null {
  return document.activeElement instanceof HTMLElement ? document.activeElement : null;
}

/** Options for {@link openDialog}. */
export interface DialogOptions {
  /** Accessible name of the dialog. */
  label: string;
  /** A wider dialog, for lists and choices. */
  wide?: boolean;
}

/**
 * Opens a modal dialog. `render` gets a function that closes it. Focus moves into the dialog (to
 * the element marked `data-autofocus`, else the first control) and is kept there until it closes.
 * Returns a function that closes it.
 */
export function openDialog(
  render: (close: () => void) => ComponentChildren,
  options: DialogOptions,
): () => void {
  const id = nextId++;
  // A dialog replaces any open menu; menus never outlive what was under them.
  const kept = layers.value.filter((l) => l.kind === 'dialog');
  const restore = layers.value.find((l) => l.kind === 'menu')?.restore ?? active();
  layers.value = [
    ...kept,
    {
      id,
      kind: 'dialog',
      render,
      label: options.label,
      wide: options.wide ?? false,
      anchor: null,
      align: 'left',
      minWidth: 0,
      matchWidth: false,
      takeFocus: true,
      restore,
    },
  ];
  return () => close(id);
}

/** Options for {@link openMenu}. */
export interface MenuOptions {
  /** Accessible name of the menu. */
  label: string;
  /** Line the menu up with the anchor's left or right edge. */
  align?: 'left' | 'right';
  /** Least width in pixels. */
  minWidth?: number;
  /** Make the menu as wide as its anchor. */
  matchWidth?: boolean;
  /** Set false to leave focus where it is (a list of results under a search box). */
  takeFocus?: boolean;
}

/** Opens a menu under an element. Arrow keys move through it. Returns a function that closes it. */
export function openMenu(
  anchor: Element,
  render: (close: () => void) => ComponentChildren,
  options: MenuOptions,
): () => void {
  const id = nextId++;
  const others = layers.value.filter((l) => l.kind !== 'menu');
  layers.value = [
    ...others,
    {
      id,
      kind: 'menu',
      render,
      label: options.label,
      wide: false,
      anchor,
      align: options.align ?? 'left',
      minWidth: options.minWidth ?? 0,
      matchWidth: options.matchWidth ?? false,
      takeFocus: options.takeFocus ?? true,
      restore: active(),
    },
  ];
  return () => close(id);
}

/** Closes any open menu, leaving dialogs. */
export function closeMenus(): void {
  if (layers.value.some((l) => l.kind === 'menu')) {
    layers.value = layers.value.filter((l) => l.kind !== 'menu');
  }
}

const FOCUSABLE =
  'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.offsetParent !== null,
  );
}

function Dialog({ entry }: { entry: LayerEntry }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const shut = (): void => close(entry.id);
  // Set initial focus before a fast first interaction can move it elsewhere.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const first =
      root.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(root)[0] ?? root;
    first.focus({ preventScroll: true });
    if (first instanceof HTMLInputElement) first.select();
  }, []);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      shut();
      return;
    }
    if (event.key !== 'Tab' || !ref.current) return;
    const list = focusables(ref.current);
    const first = list[0];
    const last = list[list.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  return (
    <>
      <button class="k-scrim" aria-label="Close" tabIndex={-1} onClick={shut} />
      <div
        class={`k-dlg${entry.wide ? ' wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={entry.label}
        tabIndex={-1}
        ref={ref}
        onKeyDown={onKeyDown}
      >
        {entry.render(shut)}
      </div>
    </>
  );
}

function Menu({ entry }: { entry: LayerEntry }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const shut = (): void => close(entry.id);
  useLayoutEffect(() => {
    const pop = ref.current;
    const host = pop?.closest<HTMLElement>('.kit');
    if (!pop || !host || !entry.anchor) return;
    const r = entry.anchor.getBoundingClientRect();
    const k = host.getBoundingClientRect();
    if (entry.matchWidth) pop.style.width = `${Math.max(entry.minWidth, r.width)}px`;
    else if (entry.minWidth) pop.style.minWidth = `${entry.minWidth}px`;
    const left = entry.align === 'right' ? r.right - k.left - pop.offsetWidth : r.left - k.left;
    pop.style.left = `${Math.max(8, Math.min(left, k.width - pop.offsetWidth - 8))}px`;
    const below = k.height - (r.bottom - k.top) - 20;
    const above = r.top - k.top - 20;
    if (below < Math.min(160, pop.offsetHeight) && above > below) {
      pop.style.maxHeight = `${above}px`;
      pop.style.top = `${Math.max(8, r.top - k.top - 6 - Math.min(pop.offsetHeight, above))}px`;
    } else {
      pop.style.top = `${r.bottom - k.top + 6}px`;
      pop.style.maxHeight = `${below}px`;
    }
    if (entry.takeFocus) focusables(pop)[0]?.focus({ preventScroll: true });
  });
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.stopPropagation();
      if (event.key === 'Escape') event.preventDefault();
      shut();
      return;
    }
    const pop = ref.current;
    if (!pop || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const list = focusables(pop);
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? list.length - 1
          : (at + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    list[next]?.focus();
  };
  return (
    <>
      {entry.takeFocus && <div class="t-catch" onPointerDown={shut} />}
      <div class="k-pop" role="menu" aria-label={entry.label} ref={ref} onKeyDown={onKeyDown}>
        {entry.render(shut)}
      </div>
    </>
  );
}

/** Renders the open dialogs and menus. Mount once, inside `.k-layer`. */
export function LayerHost(): JSX.Element {
  return (
    <>
      {layers.value.map((entry) =>
        entry.kind === 'dialog' ? (
          <Dialog key={entry.id} entry={entry} />
        ) : (
          <Menu key={entry.id} entry={entry} />
        ),
      )}
    </>
  );
}

/** Props for {@link MenuItem}. */
export interface MenuItemProps {
  /** What it says. */
  label: ComponentChildren;
  /** Icon name. */
  icon?: string;
  /** Text at the right edge, usually a shortcut. */
  hint?: string;
  /** Marks a checked item in a set of choices. */
  checked?: boolean;
  /** Greyed out. */
  disabled?: boolean;
  /** Called when chosen. */
  onSelect: () => void;
  /** Extra class names. */
  class?: string;
  /** Icon or symbol in place of `icon`. */
  lead?: ComponentChildren;
}
