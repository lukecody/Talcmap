// The full symbol set in the editor: decluttering, the builder's picture comparison, text
// amplifiers, remembered symbols, the explanations a Talc Pack carries, the Key's groups and the
// drawing source with its on-demand letter-code icons.

import type { Board, UnitItem } from '@talcmap/core';
import { explainUnit, isUnit, loadSymbolTable, seedBoard } from '@talcmap/core';
import { describe, expect, it, vi } from 'vitest';
import '../src/features/index.js';
import { keyGroups, keyRows } from '../src/features/key/index.js';
import { diffBox, padBox } from '../src/features/symbol-builder/diff.js';
import {
  AMPLIFIER_FIELDS,
  amplifierText,
  withAmplifier,
} from '../src/features/units/amplifiers.js';
import {
  DECLUTTER,
  labelLevel,
  shownSubject,
  symbolScale,
} from '../src/features/units/declutter.js';
import {
  choiceRef,
  favouriteSymbols,
  noteRecent,
  recentSymbols,
  refChoice,
  refSidc,
  symbolRef,
  toggleFavourite,
} from '../src/features/units/recents.js';
import { ensureSymbolTable, milsymbolSource } from '../src/features/units/symbols.js';
import { buildPack, packExplanations, packSymbols } from '../src/io/pack.js';
import { MISSING_SYMBOL, symbolKey } from '../src/overlay/index.js';
import { symbolExplainer, tableExplainer } from '../src/state/symbols.js';

const units = (board: Board): UnitItem[] => board.items.filter(isUnit);

/** The seed board with text amplifiers on one unit and two symbols from beyond the nine arms. */
function busyBoard(): Board {
  const board = seedBoard();
  const first = units(board)[0]!;
  first.mods = { staffComments: 'RECCE ONLY', reinforcedReduced: '(+)' };
  const extra = (id: string, sidc: string, designation: string): UnitItem => ({
    ...first,
    id,
    sidc,
    designation,
    higher: '',
    mods: undefined,
  });
  board.items.push(
    extra('x1', '10041000001614004400', '22'), // neutral field hospital
    extra('x2', '10060100001102000100', ''), // hostile attack helicopter
  );
  return board;
}

describe('declutter', () => {
  it('drops text in two steps as the view widens', () => {
    expect(labelLevel(1)).toBe('full');
    expect(labelLevel(DECLUTTER.full)).toBe('full');
    expect(labelLevel(DECLUTTER.full + 0.1)).toBe('named');
    expect(labelLevel(DECLUTTER.named)).toBe('named');
    expect(labelLevel(DECLUTTER.named + 0.1)).toBe('bare');
    // No scale yet (a view not laid out): draw everything.
    expect(labelLevel(Number.NaN)).toBe('full');
  });

  it('shrinks symbols smoothly and never below the smallest size', () => {
    expect(symbolScale(2)).toBe(1);
    expect(symbolScale(DECLUTTER.shrinkFrom)).toBe(1);
    expect(symbolScale(DECLUTTER.shrinkTo)).toBe(DECLUTTER.smallest);
    expect(symbolScale(10_000)).toBe(DECLUTTER.smallest);
    expect(symbolScale(Number.NaN)).toBe(1);
    let last = 1;
    for (let m = DECLUTTER.shrinkFrom; m <= DECLUTTER.shrinkTo; m *= 1.2) {
      const s = symbolScale(m);
      expect(s).toBeLessThanOrEqual(last);
      expect(s).toBeGreaterThanOrEqual(DECLUTTER.smallest);
      last = s;
    }
  });

  it('asks only for drawings a Talc Pack carries', () => {
    const board = busyBoard();
    const drawn = packSymbols(board, milsymbolSource('APP6'));
    for (const unit of units(board)) {
      for (const level of ['full', 'named', 'bare'] as const) {
        expect(drawn[symbolKey(shownSubject(unit, level))], `${unit.id} ${level}`).toBeDefined();
      }
    }
    const withText = units(board)[0]!;
    expect(shownSubject(withText, 'full')).toBe(withText);
    expect(shownSubject(withText, 'named')).toEqual({
      sidc: withText.sidc,
      designation: withText.designation,
      higher: withText.higher,
    });
    expect(shownSubject(withText, 'bare')).toEqual({
      sidc: withText.sidc,
      designation: '',
      higher: '',
    });
    // The three really are different drawings.
    const sizes = (['full', 'named', 'bare'] as const).map(
      (level) => drawn[symbolKey(shownSubject(withText, level))]!.width,
    );
    expect(sizes[0]).toBeGreaterThan(sizes[1]!);
    expect(sizes[1]).toBeGreaterThan(sizes[2]!);
  });
});

describe('comparing two drawings', () => {
  const image = (width: number, height: number, paint: [number, number][]): Uint8ClampedArray => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (const [x, y] of paint) data.set([0, 0, 0, 255], (y * width + x) * 4);
    return data;
  };

  it('boxes the pixels that differ', () => {
    const a = image(10, 8, [[1, 1]]);
    const b = image(10, 8, [
      [1, 1],
      [4, 2],
      [7, 5],
    ]);
    expect(diffBox(a, b, 10, 8)).toEqual({ x: 4, y: 2, w: 4, h: 4 });
    expect(diffBox(a, a, 10, 8)).toBeNull();
  });

  it('ignores differences fainter than the tolerance', () => {
    const a = image(4, 4, []);
    const b = image(4, 4, []);
    b.set([0, 0, 0, 30], 0);
    expect(diffBox(a, b, 4, 4)).toBeNull();
    expect(diffBox(a, b, 4, 4, 10)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('pads a box without leaving the picture', () => {
    expect(padBox({ x: 4, y: 2, w: 4, h: 4 }, 2, 10, 8)).toEqual({ x: 2, y: 0, w: 8, h: 8 });
    expect(padBox({ x: 0, y: 0, w: 10, h: 8 }, 5, 10, 8)).toEqual({ x: 0, y: 0, w: 10, h: 8 });
  });
});

describe('text around the symbol', () => {
  const field = (key: string): (typeof AMPLIFIER_FIELDS)[number] =>
    AMPLIFIER_FIELDS.find((f) => f.key === key)!;

  it('offers a short set first and the rest under More', () => {
    expect(AMPLIFIER_FIELDS.filter((f) => !f.more).map((f) => f.key)).toEqual([
      'reinforcedReduced',
      'staffComments',
      'additionalInformation',
    ]);
    expect(new Set(AMPLIFIER_FIELDS.map((f) => f.key)).size).toBe(AMPLIFIER_FIELDS.length);
  });

  it('sets, trims away and removes an amplifier', () => {
    const set = withAmplifier({}, field('staffComments'), 'RECCE ONLY');
    expect(set).toEqual({ staffComments: 'RECCE ONLY' });
    expect(amplifierText({ mods: set }, 'staffComments')).toBe('RECCE ONLY');
    const two = withAmplifier({ mods: set }, field('type'), 'AS90');
    expect(two).toEqual({ staffComments: 'RECCE ONLY', type: 'AS90' });
    expect(withAmplifier({ mods: two }, field('type'), '  ')).toEqual({
      staffComments: 'RECCE ONLY',
    });
    // Nothing left: no empty record on the unit.
    expect(withAmplifier({ mods: set }, field('staffComments'), '')).toBeUndefined();
  });

  it('keeps a direction as degrees from 0 to 359', () => {
    const direction = field('direction');
    expect(withAmplifier({}, direction, '45')).toEqual({ direction: 45 });
    expect(withAmplifier({}, direction, '360')).toEqual({ direction: 0 });
    expect(withAmplifier({ mods: { direction: 45 } }, direction, 'north')).toBeUndefined();
    expect(amplifierText({ mods: { direction: 45 } }, 'direction')).toBe('45');
    expect(amplifierText({}, 'direction')).toBe('');
  });

  it('draws the text', () => {
    const symbols = milsymbolSource('APP6');
    const unit = { sidc: '10031000151211020000', designation: '2', higher: 'B Coy' };
    const plain = symbols(unit);
    const drawn = symbols({ ...unit, mods: { staffComments: 'RECCE ONLY' } });
    expect(plain.svg).not.toContain('RECCE ONLY');
    expect(drawn.svg).toContain('RECCE ONLY');
    expect(drawn.width).toBeGreaterThan(plain.width);
  });
});

describe('remembered symbols', () => {
  it('keys a symbol by what it is, not its side or size', () => {
    expect(symbolRef('10031000151211020000')).toBe('10:121102:00:00');
    expect(symbolRef('10061002141211020000')).toBe('10:121102:00:00');
    expect(symbolRef('SFGPUCI----D---')).toBeNull();
    expect(choiceRef({ set: '10', entity: '161400', m2: '44' })).toBe('10:161400:00:44');
    expect(refChoice('10:161400:00:44')).toEqual({
      set: '10',
      entity: '161400',
      m1: '00',
      m2: '44',
    });
    expect(refChoice('nonsense')).toBeNull();
  });

  it('turns a key back into a code on the side and size in use', () => {
    expect(refSidc('10:121100:00:00')).toBe('10031000001211000000');
    expect(refSidc('10:121100:00:00', '10061000141205000000')).toBe('10061000141211000000');
    // A size mark means nothing on an aircraft, so it is dropped.
    expect(refSidc('01:110200:01:00', '10061000141205000000')).toBe('10060100001102000100');
    expect(refSidc('nonsense')).toBeNull();
  });

  it('lists recents newest first, once each, and keeps a dozen', () => {
    recentSymbols.value = [];
    noteRecent('10031000151211020000');
    noteRecent('10061000141205000000');
    noteRecent('10031000001211020000');
    expect(recentSymbols.value).toEqual(['10:121102:00:00', '10:120500:00:00']);
    noteRecent('SFGPUCI----D---');
    expect(recentSymbols.value).toHaveLength(2);
    for (let i = 10; i < 40; i++) noteRecent(`100310000012${i}000000`);
    expect(recentSymbols.value).toHaveLength(12);
    expect(recentSymbols.value[0]).toBe('10:123900:00:00');
  });

  it('stars and unstars', () => {
    favouriteSymbols.value = [];
    toggleFavourite('10:121100:00:00');
    toggleFavourite('10:161400:00:44');
    expect(favouriteSymbols.value).toEqual(['10:121100:00:00', '10:161400:00:44']);
    toggleFavourite('10:121100:00:00');
    expect(favouriteSymbols.value).toEqual(['10:161400:00:44']);
  });
});

describe('explanations in a Talc Pack', () => {
  it('explains every code on the board once, and the viewer reads them back the same', async () => {
    const table = await loadSymbolTable();
    const board = busyBoard();
    for (const standard of ['APP6', '2525'] as const) {
      const explain = (unit: Parameters<typeof explainUnit>[0]): ReturnType<typeof explainUnit> =>
        explainUnit(unit, { standard, table });
      const written = packExplanations(board, explain);
      expect(Object.keys(written).sort()).toEqual(
        [...new Set(units(board).map((u) => u.sidc))].sort(),
      );
      // Through JSON, as the pack file carries them.
      const viewer = tableExplainer(
        JSON.parse(JSON.stringify(written)) as Record<string, ReturnType<typeof explainUnit>>,
      );
      for (const unit of units(board)) {
        expect(viewer(unit), `${standard} ${unit.sidc}`).toEqual(explain(unit));
      }
    }
  });

  it('writes them into the pack only when given an explainer', async () => {
    const table = await loadSymbolTable();
    const board = busyBoard();
    const input = {
      board,
      base: { kind: 'training' } as never,
      mapName: 'Training Area 4',
      symbols: milsymbolSource('APP6'),
      phaseId: board.phases[0]!.id,
      brief: false,
      formatter: 'mgrs',
      maxZoom: 16,
    } as unknown as Parameters<typeof buildPack>[0];
    expect(buildPack(input).explanations).toBeUndefined();
    const pack = buildPack({ ...input, explain: (unit) => explainUnit(unit, { table }) });
    expect(pack.explanations!['10041000001614004400']!.title).toBe('Neutral field hospital');
    expect(pack.explanations!['10060100001102000100']!.title).toBe('Enemy attack helicopter');
  });

  it('says so plainly when a code is not in the pack', () => {
    const viewer = tableExplainer({});
    expect(viewer({ sidc: '10031000001211000000' })).toMatchObject({ title: 'Symbol', parts: [] });
  });
});

describe('the Key', () => {
  it('groups symbols by side with plain-English titles', async () => {
    await ensureSymbolTable();
    const board = busyBoard();
    const rows = keyRows(board);
    expect(rows.units).toHaveLength(new Set(units(board).map((u) => u.sidc)).size);
    const groups = keyGroups(rows.units);
    expect(groups.map((g) => g.name)).toEqual(['Friendly', 'Enemy', 'Neutral']);
    const titles = (name: string): string[] =>
      groups.find((g) => g.name === name)!.rows.map((r) => r.title);
    expect(titles('Neutral')).toEqual(['Neutral field hospital']);
    expect(titles('Enemy')).toContain('Enemy attack helicopter');
    for (const group of groups) {
      for (const row of group.rows) {
        expect(row.title.startsWith(group.name)).toBe(true);
        expect(row.does).not.toBe('');
      }
    }
    // The editor's explainer is what the Key reads.
    expect(symbolExplainer.value({ sidc: '10060100001102000100' }).title).toBe(
      'Enemy attack helicopter',
    );
  });
});

describe('the drawing source', () => {
  it('draws number codes at once, in either standard', () => {
    for (const standard of ['APP6', '2525'] as const) {
      const symbols = milsymbolSource(standard);
      const drawn = symbols({ sidc: '10061000141205000000', designation: '', higher: '' });
      expect(drawn).not.toBe(MISSING_SYMBOL);
      expect(drawn.svg).toContain('<svg');
    }
    // The same source each time, so its cache is shared.
    expect(milsymbolSource('APP6')).toBe(milsymbolSource('APP6'));
  });

  it('draws a placeholder for a letter code until its icons arrive, then the symbol', async () => {
    const symbols = milsymbolSource('APP6');
    const unit = { sidc: 'SHGPUCIZ---D---', designation: '', higher: '' };
    expect(symbols(unit)).toBe(MISSING_SYMBOL);
    await vi.waitFor(() => expect(symbols(unit)).not.toBe(MISSING_SYMBOL), { timeout: 10_000 });
    expect(symbols(unit).svg).toContain('<svg');
  });

  it('draws a placeholder for nonsense and never throws', () => {
    const symbols = milsymbolSource('APP6');
    expect(() => symbols({ sidc: '', designation: '', higher: '' })).not.toThrow();
  });
});
