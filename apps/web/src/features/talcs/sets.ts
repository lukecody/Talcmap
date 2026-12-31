import { DEFAULT_TALCS, addTalc, createBoard } from '@talcmap/core';
import type { Board, Talc } from '@talcmap/core';

export const sets = [
  { name: 'Standard', talcs: DEFAULT_TALCS },
  {
    name: 'Terrain study',
    talcs: ['Ground', 'Water', 'Obstacles', 'Routes', 'Key terrain', 'Chinagraph'],
  },
  {
    name: 'Exercise planning',
    talcs: [
      'Own forces',
      'Enemy',
      'Control measures',
      'Routes',
      'Exercise boundaries',
      'Safety',
      'Chinagraph',
    ],
  },
  {
    name: 'Logistics',
    talcs: ['Supply points', 'Transport', 'Routes', 'Medical', 'Recovery', 'Chinagraph'],
  },
  { name: 'Blank', talcs: ['Talc 1'] },
];
export type Preset = (typeof sets)[number];
export const presets = sets.filter((s) => s.name !== 'Blank');
type Ownership = Record<string, string[]>;
const find = (b: Board, name: string) =>
  b.talcs.find((t) => t.name.trim().toLowerCase() === name.toLowerCase());

// Adopt complete, unambiguous presets on boards from before switches were saved.
// Once a switch has been used, IDs are authoritative even if a layer is renamed.
function ownership(b: Board): Ownership {
  const raw = b.ext?.talcPresets;
  const owners: Ownership = {};
  if (raw && typeof raw === 'object') {
    for (const s of presets) {
      const ids = (raw as Record<string, unknown>)[s.name];
      if (!Array.isArray(ids)) continue;
      const existing = ids.filter(
        (id): id is string => typeof id === 'string' && b.talcs.some((t) => t.id === id),
      );
      if (existing.length || !ids.length) owners[s.name] = existing;
    }
  }
  if (!b.ext?.talcPresetNames) {
    // The previous release recorded add-ons but often omitted the starting set.
    const known = new Set(Object.values(owners).flat());
    for (const s of presets) {
      if (
        owners[s.name] ||
        !s.talcs.every((name) => b.talcs.filter((t) => t.name === name).length === 1)
      )
        continue;
      const matches = b.talcs.filter((t) => s.talcs.includes(t.name)).map((t) => t.id);
      if (matches.some((id) => !known.has(id))) owners[s.name] = matches;
    }
  }
  return owners;
}
function original(b: Board, t: Talc): string | undefined {
  const names = b.ext?.talcPresetNames;
  if (!names || typeof names !== 'object') return;
  const name = (names as Record<string, unknown>)[t.id];
  return typeof name === 'string' ? name : undefined;
}
function save(b: Board, owners: Ownership): Board {
  const ids = new Set(Object.values(owners).flat());
  const names = Object.fromEntries(
    b.talcs
      .filter((t) => ids.has(t.id))
      .map((t) => {
        // An older tracked layer may already have been renamed before this save.
        const matches = presets.some(
          (s) => owners[s.name]?.includes(t.id) && s.talcs.includes(t.name),
        );
        return [t.id, original(b, t) ?? (matches ? t.name : '')];
      }),
  );
  return { ...b, ext: { ...b.ext, talcPresets: owners, talcPresetNames: names } };
}
export function presetBoard(s: Preset, options: Parameters<typeof createBoard>[0] = {}): Board {
  const b = createBoard({ ...options, talcs: s.talcs });
  return s.name === 'Blank' ? b : save(b, { [s.name]: b.talcs.map((t) => t.id) });
}
export function activePresets(b: Board): Set<string> {
  return new Set(Object.keys(ownership(b)));
}

function changed(t: Talc) {
  return !t.on || t.locked || (t.opacity ?? 1) !== 1;
}

// Exclude shared layers before checking for changes. They stay on the board.
export function removalPlan(b: Board, s: Preset) {
  const owners = ownership(b);
  const ids = owners[s.name];
  if (!ids) return null;
  delete owners[s.name];
  const shared = new Set(Object.values(owners).flat());
  const removed = b.talcs.filter((t) => ids.includes(t.id) && !shared.has(t.id));
  const removing = new Set(removed.map((t) => t.id));
  const marks = b.items.filter((i) => i.talc !== undefined && removing.has(i.talc));
  const used = new Set(marks.map((i) => i.talc));
  const order = ids.filter((id) => removing.has(id));
  const edited = removed.filter((t, i) => {
    const name = original(b, t);
    return (
      used.has(t.id) ||
      changed(t) ||
      order[i] !== t.id ||
      (name === undefined ? !s.talcs.includes(t.name) : name !== t.name)
    );
  });
  return { removed, edited, marks: marks.length, owners };
}

export function togglePreset(b: Board, s: Preset, confirmed = false): Board {
  const plan = removalPlan(b, s);
  if (plan) {
    if (plan.edited.length && !confirmed) return b;
    const ids = new Set(plan.removed.map((t) => t.id));
    const talcs = b.talcs.filter((t) => !ids.has(t.id));
    const items = b.items.filter((i) => i.talc === undefined || !ids.has(i.talc));
    const active = ids.has(b.active) ? (talcs[0]?.id ?? '') : b.active;
    let next = { ...b, talcs, items, active };
    if (!talcs.length) {
      next = addTalc(next, { name: 'Talc 1' });
      next.ext = { ...next.ext, talcPresetBlank: next.active };
    }
    return save(next, plan.owners);
  }

  const owners = ownership(b);
  const managed = new Set(Object.values(owners).flat());
  const added = new Set<string>();
  let next = b;
  for (const name of s.talcs) {
    const t = find(next, name);
    if (!t) {
      next = addTalc(next, { name });
      added.add(next.active);
    } else if (managed.has(t.id)) added.add(t.id);
  }
  // Only retire an untouched placeholder that we created for the last switch.
  const blank = b.talcs.find((t) => t.id === b.ext?.talcPresetBlank);
  if (
    blank &&
    blank.name === 'Talc 1' &&
    !changed(blank) &&
    !b.items.some((i) => i.talc === blank.id)
  ) {
    const ext = { ...next.ext };
    delete ext.talcPresetBlank;
    next = { ...next, ext, talcs: next.talcs.filter((t) => t.id !== blank.id) };
  }
  owners[s.name] = next.talcs.filter((t) => added.has(t.id)).map((t) => t.id);
  const active = next.talcs.some((t) => t.id === b.active) ? b.active : next.talcs[0]!.id;
  return save({ ...next, active }, owners);
}
