import { describe, expect, it } from 'vitest';
import type { Board } from '../src/index.js';
import {
  BoardParseError,
  BoardSchema,
  ItemSchema,
  addUnit,
  checkBoard,
  createBoard,
  deleteItem,
  isGraphic,
  isKnownItem,
  isUnit,
  moveUnit,
  parseBoard,
  renameTalc,
  safeParseBoard,
  seedBoard,
  serialiseBoard,
  updateGraphic,
  updatePhase,
} from '../src/index.js';
import { FIXED, clone } from './helpers.js';

/** A small but complete version 2 board, as it would sit in a file. */
function sample(): Record<string, unknown> {
  return {
    v: 2,
    id: 'b1',
    title: 'Op EXAMPLE',
    sub: 'A worked example',
    created: '2026-03-01T09:00:00.000Z',
    modified: '2026-03-02T10:30:00.000Z',
    basemap: { kind: 'training-area' },
    view: { centre: [0.045, 0.031], zoom: 13.5, bearing: 0 },
    marking: { text: 'EXERCISE', colour: '#2f62d9' },
    talcs: [
      { id: 't1', name: 'Own forces', on: true },
      { id: 't2', name: 'Control measures', on: false, locked: true, opacity: 0.6 },
    ],
    active: 't1',
    phases: [
      { id: 'pa', name: 'Assembly', note: 'Form up.', offsetMin: -60 },
      { id: 'pb', name: 'Attack', note: '', offsetMin: 0 },
    ],
    hHour: '2026-03-05T06:00:00.000Z',
    items: [
      {
        id: 'u1',
        kind: 'unit',
        talc: 't1',
        sidc: '10031000151211020000',
        designation: 'B',
        higher: '1 KESTREL',
        note: '',
        mods: { quantity: '3' },
        orbat: 'node-7',
        pos: { pa: [0.011, 0.016], pb: null },
      },
      {
        id: 'g1',
        kind: 'graphic',
        talc: 't2',
        type: 'phase-line',
        name: 'RED',
        pts: [
          [0.03, 0.02],
          [0.04, 0.05],
        ],
        from: 'pa',
        until: 'pb',
        style: { colour: '#101012', width: 2, dash: [4, 2] },
        props: { width: 200 },
      },
      {
        id: 'k1',
        kind: 'ink',
        talc: 't2',
        pts: [
          [0.01, 0.01],
          [0.02, 0.02],
        ],
        pressure: [0.4, 0.9],
        colour: '#c8372d',
        width: 3.2,
      },
      { id: 'l1', kind: 'label', talc: 't1', text: 'FUP', at: [0.02, 0.03], size: 12, rot: 15 },
    ],
    orbat: { nodes: [{ id: 'node-7', name: 'B Coy' }] },
    sync: { rows: [] },
    ext: { 'route-cards': { cards: [1, 2, 3] } },
  };
}

describe('parseBoard and serialiseBoard', () => {
  it('round-trips a complete board unchanged', () => {
    const raw = sample();
    const board = parseBoard(raw);
    expect(board).toEqual(raw);
    expect(JSON.parse(serialiseBoard(board))).toEqual(raw);
    expect(parseBoard(serialiseBoard(board))).toEqual(board);
    expect(parseBoard(serialiseBoard(board, 2))).toEqual(board);
    expect(checkBoard(board)).toEqual([]);
  });

  it('accepts JSON text or a parsed value, and never changes its input', () => {
    const raw = sample();
    const before = clone(raw);
    const fromValue = parseBoard(raw);
    const fromText = parseBoard(JSON.stringify(raw));
    expect(fromText).toEqual(fromValue);
    expect(raw).toEqual(before);
    expect(fromValue).not.toBe(raw);
  });

  it('fills in optional text and repairs a dangling active talc', () => {
    const raw = sample();
    delete raw['sub'];
    raw['active'] = 'gone';
    raw['items'] = [{ id: 'u1', kind: 'unit', talc: 't1', sidc: '10031000151211020000', pos: {} }];
    raw['phases'] = [{ id: 'pa' }];
    raw['talcs'] = [{ id: 't1' }];
    const board = parseBoard(raw);
    expect(board.sub).toBe('');
    expect(board.active).toBe('t1');
    expect(board.items[0]).toMatchObject({ designation: '', higher: '', note: '' });
    expect(board.phases[0]).toEqual({ id: 'pa', name: 'Phase', note: '' });
    expect(board.talcs[0]).toEqual({ id: 't1', name: 'Talc', on: true });
  });

  it('serialises compactly by default and indented on request', () => {
    const board = parseBoard(sample());
    expect(serialiseBoard(board)).not.toContain('\n');
    expect(serialiseBoard(board, 1)).toContain('\n "title": "Op EXAMPLE"');
  });
});

describe('forward compatibility', () => {
  function future(): Record<string, unknown> {
    const raw = sample();
    raw['classification'] = { level: 'none', caveats: ['A', 'B'] };
    (raw['basemap'] as Record<string, unknown>)['variant'] = 'night';
    (raw['view'] as Record<string, unknown>)['pitch'] = 30;
    (raw['marking'] as Record<string, unknown>)['position'] = 'top';
    (raw['talcs'] as Record<string, unknown>[])[0]!['colour'] = '#ff0000';
    (raw['phases'] as Record<string, unknown>[])[1]!['duration'] = 45;
    const items = raw['items'] as Record<string, unknown>[];
    items[0]!['strength'] = { men: 120 };
    (items[1]!['style'] as Record<string, unknown>)['arrowHead'] = 'open';
    items[2]!['tilt'] = [10, 12];
    items[3]!['halo'] = true;
    // A graphic type this version has never heard of.
    items.push({
      id: 'g9',
      kind: 'graphic',
      talc: 't2',
      type: 'future-minefield-lane',
      name: 'L1',
      pts: [
        [0.03, 0.03],
        [0.031, 0.031],
      ],
      props: { lanes: 2, marked: true },
      density: 'high',
    });
    // Item kinds this version has never heard of, one of them with no talc at all.
    items.push({
      id: 'r1',
      kind: 'range-ring',
      talc: 't1',
      centre: [0.02, 0.02],
      radii: [500, 1000],
      nested: { deep: [{ a: 1 }, null, 'x'] },
    });
    items.push({ id: 'x1', kind: 'sketch3d', mesh: 'AAAA', pts: 'not even an array' });
    return raw;
  }

  it('keeps unknown fields, unknown graphic types and unknown item kinds through load and save', () => {
    const raw = future();
    const board = parseBoard(raw);
    expect(board).toEqual(raw);
    expect(JSON.parse(serialiseBoard(board))).toEqual(raw);
    expect(parseBoard(serialiseBoard(parseBoard(serialiseBoard(board))))).toEqual(raw);
  });

  it('keeps a basemap kind it does not know', () => {
    const raw = sample();
    raw['basemap'] = { kind: 'pmtiles', url: 'packs/region.pmtiles', minzoom: 8 };
    expect(parseBoard(raw).basemap).toEqual(raw['basemap']);
    raw['basemap'] = {
      kind: 'image',
      src: 'data:image/png;base64,AAAA',
      corners: [
        [-1.9, 51.3],
        [-1.7, 51.3],
        [-1.7, 51.2],
        [-1.9, 51.2],
      ],
      width: 2000,
      height: 1500,
      dpi: 300,
    };
    expect(parseBoard(raw).basemap).toEqual(raw['basemap']);
    raw['basemap'] = { kind: 'world', style: 'osm-bright' };
    expect(parseBoard(raw).basemap).toEqual(raw['basemap']);
  });

  it('tells known items from unknown ones', () => {
    const board = parseBoard(future());
    const unknown = board.items.filter((item) => !isKnownItem(item));
    expect(unknown.map((item) => item.kind)).toEqual(['range-ring', 'sketch3d']);
    expect(board.items.filter(isUnit)).toHaveLength(1);
    expect(board.items.filter(isGraphic).map((g) => g.type)).toEqual([
      'phase-line',
      'future-minefield-lane',
    ]);
  });

  it('keeps everything unknown through edits as well', () => {
    const raw = future();
    let board = parseBoard(raw);
    board = moveUnit(board, 'u1', 'pb', [0.02, 0.02]);
    board = updateGraphic(board, 'g1', { name: 'BLUE' });
    board = updateGraphic(board, 'g9', { name: 'L2' });
    board = renameTalc(board, 't1', 'Blue forces');
    board = updatePhase(board, 'pb', { note: 'Go.' });
    board = addUnit(board, { id: 'u2', sidc: '10061000141211000000', at: [0.05, 0.03] });
    board = deleteItem(board, 'k1');
    const saved = JSON.parse(serialiseBoard(board)) as Board & Record<string, unknown>;
    const item = (id: string) =>
      saved.items.find((i) => i.id === id) as unknown as Record<string, unknown>;

    expect(saved['classification']).toEqual({ level: 'none', caveats: ['A', 'B'] });
    expect(saved.ext).toEqual({ 'route-cards': { cards: [1, 2, 3] } });
    expect(saved.orbat).toEqual(raw['orbat']);
    expect(saved.sync).toEqual(raw['sync']);
    expect((saved.view as unknown as Record<string, unknown>)['pitch']).toBe(30);
    expect((saved.talcs[0] as unknown as Record<string, unknown>)['colour']).toBe('#ff0000');
    expect(saved.talcs[0]!.name).toBe('Blue forces');
    expect((saved.phases[1] as unknown as Record<string, unknown>)['duration']).toBe(45);
    expect(saved.phases[1]!.note).toBe('Go.');
    expect(item('u1')['strength']).toEqual({ men: 120 });
    expect(item('u1')['pos']).toEqual({ pa: [0.011, 0.016], pb: [0.02, 0.02] });
    expect(item('g1')['name']).toBe('BLUE');
    expect((item('g1')['style'] as Record<string, unknown>)['arrowHead']).toBe('open');
    expect(item('g9')).toMatchObject({
      type: 'future-minefield-lane',
      name: 'L2',
      density: 'high',
      props: { lanes: 2, marked: true },
    });
    expect(item('l1')['halo']).toBe(true);
    const items = raw['items'] as Record<string, unknown>[];
    expect(item('r1')).toEqual(items.find((i) => i['id'] === 'r1'));
    expect(item('x1')).toEqual(items.find((i) => i['id'] === 'x1'));
    expect(saved.items.map((i) => i.id)).toEqual(['u1', 'g1', 'l1', 'g9', 'r1', 'x1', 'u2']);
  });
});

describe('rejecting what is not a board', () => {
  const code = (input: unknown): string => {
    const result = safeParseBoard(input);
    return result.ok ? 'ok' : result.error.code;
  };

  it('explains why', () => {
    expect(code('{ not json')).toBe('not-json');
    expect(code('[]')).toBe('not-a-board');
    expect(code(null)).toBe('not-a-board');
    expect(code(42)).toBe('not-a-board');
    expect(code({})).toBe('not-a-board');
    expect(code({ v: 2 })).toBe('invalid');
    expect(code({ v: 0, items: [], talcs: [], phases: [] })).toBe('not-a-board');
    expect(code({ ...sample(), v: 3 })).toBe('newer-version');
    expect(code(sample())).toBe('ok');
  });

  it('throws a BoardParseError that says where the fault is', () => {
    const raw = sample();
    (raw['items'] as Record<string, unknown>[])[1]!['pts'] = [[0.03, 'north']];
    (raw['items'] as Record<string, unknown>[])[0]!['sidc'] = 12;
    let error: unknown;
    try {
      parseBoard(raw);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BoardParseError);
    const e = error as BoardParseError;
    expect(e.code).toBe('invalid');
    expect(e.issues.map((i) => i.path)).toEqual(['items[0].sidc', 'items[1].pts[0][1]']);
    expect(e.message).toContain('items[0].sidc');
    expect(e.message).toContain('and 1 more');
  });

  it('rejects boards with no talcs or phases, positions off the globe, and bad ids', () => {
    const invalid = (change: (raw: Record<string, unknown>) => void): boolean => {
      const raw = sample();
      change(raw);
      return !safeParseBoard(raw).ok;
    };
    expect(invalid((r) => (r['talcs'] = []))).toBe(true);
    expect(invalid((r) => (r['phases'] = []))).toBe(true);
    expect(invalid((r) => delete r['basemap'])).toBe(true);
    expect(invalid((r) => delete r['id'])).toBe(true);
    expect(invalid((r) => (r['items'] = [{ kind: 'unit' }]))).toBe(true);
    expect(invalid((r) => (r['items'] = [{ id: '', kind: 'mystery' }]))).toBe(true);
    expect(invalid((r) => (r['items'] = [{ id: 'a' }]))).toBe(true);
    expect(invalid((r) => (r['items'] = ['text']))).toBe(true);
    expect(invalid((r) => (r['view'] = { centre: [200, 0], zoom: 3 }))).toBe(true);
    expect(invalid((r) => (r['view'] = { centre: [0, 91], zoom: 3 }))).toBe(true);
    expect(invalid((r) => (r['ext'] = 'text'))).toBe(true);
    expect(invalid((r) => (r['basemap'] = { kind: 'image', src: 'x.png' }))).toBe(true);
    expect(invalid(() => undefined)).toBe(false);
  });
});

describe('schema pieces', () => {
  it('checks known kinds against their own schema and lets others through', () => {
    expect(
      ItemSchema.safeParse({ id: 'a', kind: 'label', talc: 't', text: 'x', at: [0, 0] }).success,
    ).toBe(true);
    expect(ItemSchema.safeParse({ id: 'a', kind: 'label', talc: 't' }).success).toBe(false);
    expect(ItemSchema.safeParse({ id: 'a', kind: 'something-new', whatever: 1 }).success).toBe(
      true,
    );
    expect(BoardSchema.safeParse(sample()).success).toBe(true);
  });

  it('created and seeded boards are valid and tidy', () => {
    const blank = createBoard(FIXED);
    expect(parseBoard(serialiseBoard(blank))).toEqual(blank);
    expect(checkBoard(blank)).toEqual([]);
    const seeded = seedBoard(FIXED);
    expect(parseBoard(serialiseBoard(seeded))).toEqual(seeded);
    expect(checkBoard(seeded)).toEqual([]);
  });
});

describe('checkBoard', () => {
  it('finds loose ends', () => {
    const raw = sample();
    const items = raw['items'] as Record<string, unknown>[];
    items[0]!['pos'] = { pa: [0.011, 0.016], zz: [0.02, 0.02] };
    items[1]!['from'] = 'nowhere';
    items[1]!['pts'] = [[0.03, 0.02]];
    items[2]!['talc'] = 'missing';
    items.push({ ...items[3]!, text: 'again' });
    items.push({
      id: 'u9',
      kind: 'unit',
      talc: 't1',
      sidc: '10031000151211020000',
      pos: { pb: null },
    });
    (raw['talcs'] as unknown[]).push({ id: 't1', name: 'Copy', on: true });
    (raw['phases'] as unknown[]).push({ id: 'pa', name: 'Copy', note: '' });
    const warnings = checkBoard(parseBoard(raw));
    const about = (id: string) => warnings.filter((w) => w.id === id).map((w) => w.message);
    expect(about('t1')).toEqual(['Two talcs share this id.']);
    expect(about('pa')).toEqual(['Two phases share this id.']);
    expect(about('u1')).toEqual(['It has a position for a phase that does not exist (zz).']);
    expect(about('g1')).toEqual([
      'Its "from" names a phase that does not exist (nowhere).',
      'It has fewer than two points.',
    ]);
    expect(about('k1')).toEqual(['It is on a talc that does not exist (missing).']);
    expect(about('l1')).toEqual(['Two items share this id.']);
    expect(about('u9')).toEqual(['It is never on the board.']);
  });
});
