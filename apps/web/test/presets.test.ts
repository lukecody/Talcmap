import { describe, expect, it } from 'vitest';
import {
  addLabel,
  createBoard,
  renameTalc,
  updateTalc,
  serialiseBoard,
  parseBoard,
} from '@talcmap/core';
import {
  removalPlan,
  presetBoard,
  activePresets,
  sets,
  togglePreset,
} from '../src/features/talcs/sets.js';
const logistics = sets.find((s) => s.name === 'Logistics')!;
const terrain = sets.find((s) => s.name === 'Terrain study')!;

describe('talc preset switches', () => {
  it('removes only its own empty layers and releases shared layers on the last switch', () => {
    const b = createBoard({ talcs: ['Ground', 'Route notes'] });
    const both = togglePreset(togglePreset(b, terrain), logistics);
    const once = togglePreset(both, terrain);
    expect(once.talcs.map((t) => t.name)).toContain('Routes');
    expect(once.talcs.map((t) => t.name)).toContain('Chinagraph');
    expect(togglePreset(once, logistics).talcs).toEqual(b.talcs);
  });
  it('keeps user edits and content after saving and reopening', () => {
    const b = togglePreset(createBoard(), logistics);
    const id = (name: string) => b.talcs.find((t) => t.name === name)!.id;
    const withMarks = addLabel(b, { at: [1, 2], text: 'Keep', talc: id('Medical') });
    const locked = updateTalc(withMarks, id('Recovery'), { locked: true });
    const named = renameTalc(locked, id('Routes'), 'My route');
    const restored = parseBoard(serialiseBoard(named));
    expect(activePresets(restored).has('Logistics')).toBe(true);
    const plan = removalPlan(restored, logistics)!;
    expect(plan.marks).toBe(1);
    expect(plan.edited.map((t) => t.name)).toEqual(['My route', 'Medical', 'Recovery']);
    expect(togglePreset(restored, logistics)).toBe(restored);
    const off = togglePreset(restored, logistics, true);
    expect(off.items).toEqual([]);
    expect(off.talcs).toEqual(createBoard().talcs);
    expect(activePresets(off).has('Logistics')).toBe(false);
    expect(togglePreset(off, logistics).talcs.filter((t) => t.name === 'Medical')).toHaveLength(1);
  });
  it('protects other active presets and asks before deleting marks on legacy boards', () => {
    const b = createBoard({
      talcs: [...createBoard().talcs.map((t) => t.name), ...logistics.talcs.slice(0, -1)],
    });
    const marked = addLabel(b, {
      text: 'Note',
      at: [0, 0],
      talc: b.talcs.find((t) => t.name === 'Medical')!.id,
    });
    const { removed, edited } = removalPlan(marked, logistics)!;
    expect(removed.map((t) => t.name)).toEqual([
      'Supply points',
      'Transport',
      'Routes',
      'Medical',
      'Recovery',
    ]);
    expect(edited.map((t) => t.name)).toEqual(['Medical']);
    expect(togglePreset(marked, logistics)).toBe(marked);
    const next = togglePreset(marked, logistics, true);
    expect(next.items).toHaveLength(0);
    expect(next.talcs.map((t) => t.name)).toContain('Chinagraph');
  });

  it('recognises the original set alongside older saved add-ons', () => {
    const b = togglePreset(createBoard(), logistics);
    const earlier = {
      ...b,
      ext: { talcPresets: { Logistics: b.talcs.slice(4).map((t) => t.id) } },
    };
    expect(activePresets(earlier)).toEqual(new Set(['Standard', 'Logistics']));
    const changed = renameTalc(earlier, b.talcs[4]!.id, 'Supplies');
    const more = togglePreset(changed, terrain);
    expect(togglePreset(more, logistics)).toBe(more);
  });
  it('leaves a writable layer when switching off a new-board preset', () => {
    const off = togglePreset(presetBoard(terrain), terrain);
    expect(off.talcs).toHaveLength(1);
    expect(off.active).toBe(off.talcs[0]!.id);
    expect(off.talcs[0]!.name).toBe('Talc 1');
    expect(togglePreset(off, terrain).talcs.map((t) => t.name)).toEqual(terrain.talcs);
    const drawn = addLabel(off, { at: [0, 0], text: 'Keep' });
    expect(togglePreset(drawn, terrain).talcs).toContainEqual(off.talcs[0]);
  });
  it('ignores edits on shared and pre-existing layers, and warns before removing the last owner', () => {
    const initial = createBoard({ talcs: ['Ground'] });
    const b = togglePreset(togglePreset(initial, terrain), logistics);
    const shared = b.talcs.find((t) => t.name === 'Routes')!;
    const used = addLabel(b, { talc: shared.id, text: 'Route', at: [0, 0] });
    const off = togglePreset(used, terrain);
    expect(off.items).toEqual(used.items);
    expect(off.talcs).toContainEqual(initial.talcs[0]);
    expect(togglePreset(off, logistics)).toBe(off);
    expect(removalPlan(off, logistics)!.marks).toBe(1);
  });
  it('warns for layer settings and a rename to another preset layer name', () => {
    const b = togglePreset(createBoard(), logistics);
    const id = b.talcs.find((t) => t.name === 'Medical')!.id;
    for (const patch of [{ name: 'Recovery' }, { locked: true }, { opacity: 0.5 }, { on: false }]) {
      const edited = updateTalc(b, id, patch);
      expect(togglePreset(edited, logistics)).toBe(edited);
      expect(removalPlan(edited, logistics)!.edited.map((t) => t.id)).toEqual([id]);
    }
  });
});
