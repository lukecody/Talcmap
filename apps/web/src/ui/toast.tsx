// Toasts: one short message at the bottom of the app, optionally with an action such as Undo.

import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { Icon } from './Icon.js';

interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

const current = signal<Toast | null>(null);
let timer: ReturnType<typeof setTimeout> | null = null;
let nextId = 1;

/** Options for {@link toast}. */
export interface ToastOptions {
  /** Keep it up until it is dismissed or replaced, instead of a few seconds. */
  sticky?: boolean;
}

/** Shows a message for a few seconds. With `actionLabel` and `action`, adds a button. */
export function toast(
  message: string,
  actionLabel?: string,
  action?: () => void,
  options: ToastOptions = {},
): void {
  const id = nextId++;
  current.value =
    actionLabel && action
      ? { id, message, action: { label: actionLabel, run: action } }
      : { id, message };
  if (timer !== null) clearTimeout(timer);
  timer = null;
  if (options.sticky) return;
  timer = setTimeout(
    () => {
      if (current.value?.id === id) current.value = null;
    },
    actionLabel ? 6000 : 4200,
  );
}

/** Removes the toast. */
export function dismissToast(): void {
  current.value = null;
}

/** Renders the toast. Mount once. */
export function Toasts(): JSX.Element {
  const t = current.value;
  return (
    <div class="t-toasts" role="status" aria-live="polite">
      {t && (
        <div class="k-toast" key={t.id}>
          <span>{t.message}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                const run = t.action?.run;
                dismissToast();
                run?.();
              }}
            >
              {t.action.label}
            </button>
          )}
          <button type="button" class="k-tx" aria-label="Dismiss" onClick={dismissToast}>
            <Icon name="x" size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
