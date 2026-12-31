// Pure helpers inside features: the palette's filter, the Key's rows, the scale bar and the
// measuring text.

import { seedBoard, toggleTalc, trainingAreaToLonLat } from '@talcmap/core';
import { describe, expect, it } from 'vitest';
import '../src/features/index.js';
import { commands } from '../src/app/commands.js';
import type { Command } from '../src/app/commands.js';
import { friendlyDate } from '../src/app/Home.js';
import { keyRows } from '../src/features/key/index.js';
import { measureText } from '../src/features/measure/index.js';
import { filterCommands } from '../src/features/palette/index.js';
import { scaleBar } from '../src/features/view/index.js';
import { viewOnly } from '../src/state/ui.js';

describe('command palette', () => {
  const cmd = (
    id: string,
    title: string,
    group: string,
    extra: Partial<Command> = {},
  ): Command => ({
    id,
    title,
    group,
    run: () => undefined,
    ...extra,
  });
  const list = [
    cmd('a', 'Add phase', 'Phases'),
    cmd('b', 'Next phase', 'Phases'),
    cmd('c', 'Place a unit', 'Tools'),
    cmd('d', 'Hidden', 'Tools', { palette: false }),
    cmd('e', 'Not now', 'Tools', { when: () => false }),
    cmd('app.palette', 'Command palette', 'App'),
  ];

  it('lists everything it may, in order, for an empty query', () => {
    expect(filterCommands(list, '').map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('wants every word, in the title or the group, and puts title starts first', () => {
    expect(filterCommands(list, 'phase').map((c) => c.id)).toEqual(['a', 'b']);
    expect(filterCommands(list, 'ph ne').map((c) => c.id)).toEqual(['b']);
    expect(filterCommands(list, 'tools').map((c) => c.id)).toEqual(['c']);
    expect(filterCommands(list, 'n').map((c) => c.id)[0]).toBe('b');
    expect(filterCommands(list, 'xyz')).toEqual([]);
  });

  it('offers the real commands, and fewer to a viewer', () => {
    const all = filterCommands(commands(), '').length;
    expect(all).toBeGreaterThan(25);
    viewOnly.value = true;
    const viewing = filterCommands(commands(), '').map((c) => c.id);
    viewOnly.value = false;
    expect(viewing.length).toBeLessThan(all);
    expect(viewing).not.toContain('tool.unit');
    expect(viewing).toContain('phase.next');
  });
});

describe('key', () => {
  it('lists each distinct symbol once with a count, then the kinds of graphic', () => {
    const board = seedBoard();
    const rows = keyRows(board);
    const sidcs = rows.units.map((r) => r.unit.sidc);
    expect(new Set(sidcs).size).toBe(sidcs.length);
    expect(rows.units.reduce((n, r) => n + r.count, 0)).toBe(
      board.items.filter((i) => i.kind === 'unit').length,
    );
    const mech = rows.units.find((r) => r.title === 'Friendly mechanised infantry platoon')!;
    expect(mech.count).toBe(3);
    expect(mech.does).toContain('armoured vehicles');
    expect(rows.graphics.map((g) => g.name)).toEqual(
      expect.arrayContaining([
        'Phase line',
        'Start line',
        'Axis of advance',
        'Objective',
        'Chinagraph',
      ]),
    );
  });

  it('leaves out talcs that are hidden', () => {
    const board = seedBoard();
    const enemy = board.talcs.find((t) => t.name === 'Enemy')!;
    const rows = keyRows(toggleTalc(board, enemy.id, false));
    expect(rows.units.every((r) => !r.title.startsWith('Enemy'))).toBe(true);
    expect(rows.units.length).toBeLessThan(keyRows(board).units.length);
  });
});

describe('scale bar', () => {
  it('picks a round length no longer than the target', () => {
    expect(scaleBar(9.1)).toEqual({ metres: 1000, pixels: 1000 / 9.1, label: '1 km' });
    expect(scaleBar(4.5).label).toBe('200 m');
    expect(scaleBar(0.3).label).toBe('20 m');
    expect(scaleBar(60).label).toBe('5 km');
    for (const mpp of [0.07, 0.9, 3.3, 14, 250]) {
      const bar = scaleBar(mpp, 110);
      expect(bar.pixels).toBeLessThanOrEqual(110);
      expect(bar.pixels).toBeGreaterThan(110 * 0.39);
    }
  });
});

describe('measure', () => {
  it('gives distance and bearing in degrees and mils, once each', () => {
    const a = trainingAreaToLonLat([1000, 1000]);
    const east = trainingAreaToLonLat([2240, 1000]);
    const north = trainingAreaToLonLat([1000, 400]);
    expect(measureText(a, east)).toBe('1.24 km · 090° · 1600 mils');
    expect(measureText(a, north)).toBe('600 m · 000° · 0000 mils');
  });
});

describe('home', () => {
  it('writes dates the way people say them', () => {
    const now = new Date(2026, 5, 15, 14, 30);
    expect(friendlyDate(new Date(2026, 5, 15, 9, 5).toISOString(), now)).toBe('Today 09:05');
    expect(friendlyDate(new Date(2026, 5, 14, 23, 0).toISOString(), now)).toBe('Yesterday 23:00');
    expect(friendlyDate(new Date(2026, 2, 3, 12, 0).toISOString(), now)).toBe('3 Mar 2026');
    expect(friendlyDate(new Date(2024, 2, 3, 12, 0).toISOString(), now)).toBe('3 Mar 2024');
    expect(friendlyDate('not a date', now)).toBe('');
  });
});
