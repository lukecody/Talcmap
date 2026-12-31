// Settings: small preferences kept on the device. A feature registers a setting with its default
// and how to show it; the Settings dialog lists them all, and `setting(key)` is a signal.

import { signal } from '@preact/signals';
import type { Signal } from '@preact/signals';
import type { KeyValueStore } from '../platform/index.js';

/** One setting. */
export interface SettingDef<T extends string | boolean | number = string | boolean | number> {
  /** Unique key, `area.name`: `symbols.standard`. */
  key: string;
  /** Label in the Settings dialog. */
  label: string;
  /** A line of explanation under the label. */
  description?: string;
  /** Value until the user changes it. */
  default: T;
  /** How it is shown: a switch, slider, set of choices or text field. */
  ui:
    | { kind: 'toggle' }
    | { kind: 'range'; min: number; max: number; step: number; unit: string; when?: string }
    | { kind: 'choice'; options: readonly { value: T; label: string }[] }
    | { kind: 'text'; placeholder?: string };
}

const defs = new Map<string, SettingDef>();
const values = new Map<string, Signal<string | boolean | number>>();
let store: KeyValueStore | null = null;
const PREFIX = 'settings/';

/** Adds a setting, or replaces the definition with the same key (its value is kept). */
export function registerSetting<T extends string | boolean | number>(def: SettingDef<T>): void {
  defs.set(def.key, def);
  if (!values.has(def.key)) values.set(def.key, signal(def.default));
}

/** Every registered setting, in the order they were registered. */
export function settings(): SettingDef[] {
  return [...defs.values()];
}

/** The live value of a setting. Unknown keys give a signal holding undefined. */
export function setting<T extends string | boolean | number>(key: string): Signal<T> {
  let value = values.get(key);
  if (!value) {
    value = signal(defs.get(key)?.default as string | boolean | number);
    values.set(key, value);
  }
  return value as unknown as Signal<T>;
}

/** Changes a setting and saves it. */
export function setSetting(key: string, value: string | boolean | number): void {
  setting(key).value = value;
  void store?.set(PREFIX + key, value).catch(() => undefined);
}

/** Reads saved values from storage. Call once at start-up, after features have registered. */
export async function loadSettings(storage: KeyValueStore): Promise<void> {
  store = storage;
  for (const row of await storage.list<string | boolean | number>(PREFIX)) {
    const key = row.key.slice(PREFIX.length);
    const def = defs.get(key);
    if (def && typeof row.value !== typeof def.default) continue;
    setting(key).value = row.value;
  }
}
