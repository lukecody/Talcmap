// The tactical graphics in the editor: every catalogue type drawn, hit, reshaped; the palette's
// search; pressure ink; text labels; range presets; what goes into a Talc Pack.

import type { Board, GraphicItem, InkItem, LabelItem, LonLat, Point } from '@talcmap/core';
import {
  DRAW_RULES,
  TACTICAL_GRAPHICS,
  createBoard,
  derivePoints,
  graphicSymbol,
  tacticalGraphic,
  trainingAreaBounds,
} from '@talcmap/core';
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/features/index.js';
import {
  INK_WIDTHS,
  hasPressure,
  inkMarkup,
  inkOutline,
  inkWidth,
} from '../src/features/chinagraph/render.js';
import {
  COMMON_GRAPHICS,
  recentGraphics,
  rememberGraphic,
  searchGraphics,
} from '../src/features/graphics/palette.js';
import {
  EXAMPLE_PRESETS,
  parsePresets,
  parseRadii,
  ringProps,
} from '../src/features/graphics/ranges.js';
import { iconPaths, thumbnail } from '../src/features/graphics/thumb.js';
import { labelRot, labelSize } from '../src/features/labels/render.js';
import { packSymbols } from '../src/io/pack.js';
import {
  MISSING_SYMBOL,
  fitView,
  graphicDef,
  hitTest,
  itemKind,
  mercatorProjection,
  renderScene,
  sceneToSvg,
  symbolKey,
} from '../src/overlay/index.js';
import type { SceneInput, SymbolSource } from '../src/overlay/index.js';
import { setSetting } from '../src/state/settings.js';
import { tools } from '../src/tools/registry.js';

const symbols: SymbolSource = () => MISSING_SYMBOL;
const projection = mercatorProjection(fitView(trainingAreaBounds(), 1000, 700), 1000, 700);
const empty = createBoard({ id: 'b', now: '2026-01-02T03:04:05.000Z' });
const talc = empty.talcs[0]!.id;
const phase = empty.phases[0]!.id;

/** Where a user would click to draw each rule, in board pixels. */
function clicks(rule: keyof typeof DRAW_RULES): Point[] {
  switch (rule) {
    case 'line':
      return [
        [220, 410],
        [400, 320],
        [560, 380],
        [740, 300],
      ];
    case 'area':
      return [
        [330, 430],
        [310, 280],
        [500, 220],
        [680, 300],
        [650, 450],
      ];
    case 'axis':
      return [
        [240, 450],
        [470, 400],
        [720, 250],
      ];
    case 'point':
    case 'ring':
      return [[500, 350]];
    case 'sector':
      return [
        [500, 420],
        [380, 200],
        [650, 220],
      ];
    default:
      return [
        [370, 380],
        [620, 340],
      ];
  }
}

function make(type: string, extra: Partial<GraphicItem> = {}): GraphicItem {
  const row = tacticalGraphic(type)!;
  const pts = derivePoints(row, clicks(row.rule)).map((p) => projection.unproject(p));
  return {
    id: `g-${type}`,
    kind: 'graphic',
    talc,
    type,
    name: 'RED',
    pts,
    ...(row.rule === 'ring' ? { props: { r1: 600, r2: 1200 } } : {}),
    ...extra,
  };
}

function scene(items: Board['items'], extra: Partial<SceneInput> = {}): SceneInput {
  return { board: { ...empty, items }, projection, phase: { phase }, symbols, ...extra };
}

const every = TACTICAL_GRAPHICS.map((row) => [row.type, row] as const);
const bad = /NaN|undefined|Infinity/;

describe('every catalogue type on the overlay', () => {
  it('has a renderer, an icon and an explanation', () => {
    for (const row of TACTICAL_GRAPHICS) {
      const def = graphicDef(row.type);
      expect(def, row.type).toBeDefined();
      expect(def!.icon, row.type).toBeTruthy();
      expect(def!.fields?.length ?? 0, row.type).toBeGreaterThan(0);
    }
  });

  it.each(every)('%s: draws, can be hit, and shows handles when selected', (type, row) => {
    const item = make(type);
    const nodes = renderScene(scene([item]));
    // An objective has an independently layered caption above the movement trails.
    expect(nodes.map((node) => node.key)).toEqual(
      type === 'objective' ? [`i:${item.id}`, `x:${item.id}:caption`] : [`i:${item.id}`],
    );
    const svg = nodes.map((node) => node.svg).join('');
    expect(svg.length).toBeGreaterThan(20);
    expect(svg).not.toMatch(bad);
    // Something of it is under one of its own control points, or beside it for an arrow's width.
    // (a road block is drawn at the middle of its two points).
    const control = item.pts.map((p) => projection.project(p));
    const between = control
      .slice(1)
      .map((p, i): Point => [(p[0] + control[i]![0]) / 2, (p[1] + control[i]![1]) / 2]);
    const hit = [...control, ...between].some(
      (p) => hitTest(scene([item]), p, { tolerance: 8 })?.id === item.id,
    );
    expect(hit).toBe(true);
    // Far from it there is nothing.
    expect(hitTest(scene([item]), [20, 20], { tolerance: 8 })).toBeNull();
    const selected = renderScene(scene([item], { selection: [item.id], handles: true }));
    const highlight = selected.find((n) => n.key === 'selection')!.svg;
    expect(highlight).not.toMatch(bad);
    // A dot for every control point (a ring: one for each radius and one to add another). A
    // point symbol has none: it is dragged by its body.
    const dots = (highlight.match(/<circle/g) ?? []).length;
    if (row.rule === 'point') expect(highlight).toContain('<rect');
    else expect(dots).toBeGreaterThanOrEqual(row.rule === 'ring' ? 3 : item.pts.length);
  });

  it.each(every)('%s: reshapes without losing or spoiling its points', (type, row) => {
    const item = make(type);
    const kind = itemKind('graphic')!;
    const handles = kind.handles!(item, {
      ...scene([item]),
      selection: new Set([item.id]),
      scale: 1,
    });
    const fixed = row.rule === 'ring' || row.rule === 'sector';
    expect(handles.length > 0).toBe(row.rule !== 'point');
    for (const handle of handles) {
      const to = projection.unproject([handle.at[0] + 23, handle.at[1] - 17]);
      const next = kind.reshape!(item, {
        index: handle.index,
        kind: handle.kind,
        to,
        projection,
      }) as GraphicItem;
      for (const p of next.pts) expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
      const spec = DRAW_RULES[row.rule];
      // A dot between two points adds a point; on a ring or an arc it adds or moves a range.
      if (handle.kind === 'midpoint' && !fixed) expect(next.pts.length).toBe(item.pts.length + 1);
      else expect(next.pts.length).toBe(item.pts.length);
      if (!spec.open) expect(next.pts.length).toBe(spec.points);
      expect(renderScene(scene([next]))[0]!.svg).not.toMatch(bad);
      // The original is not touched.
      expect(item.pts).toEqual(make(type).pts);
    }
  });

  it('draws hostile graphics in red and planned ones dashed', () => {
    const plain = renderScene(scene([make('task-block')]))[0]!.svg;
    expect(plain).not.toContain('#c8372d');
    expect(plain).not.toContain('stroke-dasharray');
    const hostile = renderScene(scene([make('task-block', { props: { side: 'hostile' } })]))[0]!
      .svg;
    expect(hostile).toContain('#c8372d');
    const planned = renderScene(scene([make('task-block', { props: { status: 'planned' } })]))[0]!
      .svg;
    expect(planned).toContain('stroke-dasharray');
    // The five first graphics take the same two settings.
    const line = renderScene(
      scene([make('phase-line', { props: { side: 'hostile', status: 'planned' } })]),
    )[0]!.svg;
    expect(line).toContain('#c8372d');
    expect(line).toContain('stroke-dasharray');
  });

  it('asks for a point symbol by its code, and writes the name beside those that hide it', () => {
    const asked: string[] = [];
    const record: SymbolSource = (subject) => {
      asked.push(symbolKey(subject));
      return MISSING_SYMBOL;
    };
    const checkpoint = make('checkpoint', { name: '7' });
    const post = make('observation-post', { name: 'OP 2' });
    const nodes = renderScene(scene([checkpoint, post], { symbols: record }));
    expect(asked).toEqual([symbolKey(graphicSymbol(checkpoint)!), symbolKey(graphicSymbol(post)!)]);
    expect(nodes.find((n) => n.key === `i:${post.id}`)!.svg).toContain('OP 2');
    expect(nodes.find((n) => n.key === `i:${checkpoint.id}`)!.svg).not.toContain('>7<');
  });

  it('draws a ring per radius and labels each with its distance', () => {
    const svg = renderScene(scene([make('range-ring', { name: 'MOR' })]))[0]!.svg;
    expect(svg).toContain('MOR 600 m');
    expect(svg).toContain('MOR 1.20 km');
  });

  it('writes an arc’s limits in degrees and mils', () => {
    const svg = renderScene(scene([make('range-sector')]))[0]!.svg;
    expect(svg).toMatch(/\d{3}° \d{4} mils/);
  });

  it('shows no handles on a locked graphic', () => {
    const item = { ...make('task-block'), locked: true };
    const selected = renderScene(scene([item], { selection: [item.id], handles: true }));
    expect(selected.find((n) => n.key === 'selection')!.svg).not.toContain('<circle');
  });

  it('exports every type to a picture without a hole in it', () => {
    const items = TACTICAL_GRAPHICS.map((row) => make(row.type));
    const svg = sceneToSvg(renderScene(scene(items)));
    expect(svg).not.toMatch(bad);
    expect((svg.match(/<g/g) ?? []).length).toBeGreaterThanOrEqual(items.length);
  });
});

describe('the graphics palette', () => {
  beforeEach(() => setSetting('graphics.recent', ''));

  it('lists everything for an empty search', () => {
    expect(searchGraphics('')).toHaveLength(TACTICAL_GRAPHICS.length);
    expect(searchGraphics('   ')).toHaveLength(TACTICAL_GRAPHICS.length);
  });

  it('finds graphics by British name, US name, abbreviation and meaning', () => {
    const types = (text: string): string[] => searchGraphics(text).map((row) => row.type);
    expect(types('start line')[0]).toBe('start-line');
    expect(types('line of departure')).toContain('start-line');
    expect(types('FSCL')[0]).toBe('fire-support-coordination-line');
    expect(types('fup')).toContain('attack-position');
    expect(types('nai')[0]).toBe('named-area-of-interest');
    expect(types('BLOCK')).toContain('task-block');
    expect(types('wire')).toContain('wire');
    expect(types('zzzz')).toEqual([]);
    // Every word typed has to match.
    expect(types('axis main')[0]).toBe('axis-main');
    expect(types('axis main').length).toBeLessThan(types('axis').length);
  });

  it('keeps the most common few to hand, all real types', () => {
    expect(COMMON_GRAPHICS.length).toBeGreaterThanOrEqual(6);
    for (const type of COMMON_GRAPHICS) expect(tacticalGraphic(type), type).toBeDefined();
  });

  it('remembers what was drawn last, newest first, once each', () => {
    expect(recentGraphics()).toEqual([]);
    rememberGraphic('task-block');
    rememberGraphic('wire');
    rememberGraphic('task-block');
    expect(recentGraphics()).toEqual(['task-block', 'wire']);
    for (const row of TACTICAL_GRAPHICS.slice(0, 20)) rememberGraphic(row.type);
    expect(recentGraphics().length).toBeLessThanOrEqual(8);
    // A type that no longer exists is dropped.
    setSetting('graphics.recent', 'nope,wire');
    expect(recentGraphics()).toEqual(['wire']);
  });

  it.each(every)('%s: has a thumbnail drawn by its own generator', (_type, row) => {
    const svg = thumbnail(row);
    if (row.rule === 'point') {
      // Point symbols are drawn by the symbol source, not by a generator.
      expect(svg).toBe('');
      return;
    }
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).not.toMatch(bad);
    expect(svg).toMatch(/<(path|circle|g|text)/);
    expect(iconPaths(row)).not.toMatch(bad);
  });

  it('keeps the gaps open in dashed graphics, even at toolbar size', () => {
    const row = tacticalGraphic('probable-line-of-deployment')!;
    for (const svg of [thumbnail(row), iconPaths(row)]) {
      const dashes = svg.match(/<path [^>]*stroke-dasharray[^>]*>/g) ?? [];
      expect(dashes.length).toBeGreaterThan(0);
      for (const path of dashes) expect(path).toContain('stroke-linecap="butt"');
    }
  });

  it('has its tools on the toolbar', () => {
    const ids = tools().map((tool) => tool.id);
    for (const id of ['graphics', 'text', 'ink', 'line', 'axis', 'area']) expect(ids).toContain(id);
  });
});

describe('chinagraph', () => {
  const pts: Point[] = Array.from({ length: 30 }, (_, i) => [
    100 + i * 6,
    200 + Math.sin(i / 4) * 20,
  ]);

  it('knows a stroke with pen pressure from one without', () => {
    expect(
      hasPressure(
        pts,
        pts.map(() => 0.5),
      ),
    ).toBe(true);
    expect(hasPressure(pts, undefined)).toBe(false);
    expect(hasPressure(pts, [0.5, 0.5])).toBe(false);
    expect(
      hasPressure(
        pts,
        pts.map((_, i) => (i === 3 ? Number.NaN : 0.5)),
      ),
    ).toBe(false);
    expect(hasPressure([pts[0]!], [0.5])).toBe(false);
  });

  it('draws a stroke without pressure as the even line it always was', () => {
    const svg = inkMarkup(pts, '#c8372d', 3.2);
    expect(svg).toContain('fill="none"');
    expect(svg).toContain('stroke="#c8372d"');
    expect(svg).toContain('stroke-width="3.2"');
    expect(inkMarkup([], '#c8372d', 3.2)).toBe('');
  });

  it('draws a stroke with pressure as a filled outline', () => {
    const svg = inkMarkup(
      pts,
      '#2f62d9',
      3.2,
      pts.map((_, i) => 0.2 + (i / 30) * 0.7),
    );
    expect(svg).toContain('fill="#2f62d9"');
    expect(svg).not.toContain('stroke=');
    expect(svg).not.toMatch(bad);
    expect(svg.endsWith('Z" fill="#2f62d9" opacity=".88"/>')).toBe(true);
  });

  /** The widest the outline gets across the stroke, near a given x. */
  function widthAt(outline: Point[], x: number): number {
    const near = outline.filter((p) => Math.abs(p[0] - x) < 8).map((p) => p[1]);
    return Math.max(...near) - Math.min(...near);
  }

  it('makes the outline wider where the pen pressed harder', () => {
    const flat: Point[] = Array.from({ length: 40 }, (_, i) => [100 + i * 5, 200]);
    const outline = inkOutline(
      flat,
      flat.map((_, i) => (i < 20 ? 0.15 : 0.95)),
      4,
    );
    expect(outline.length).toBeGreaterThan(20);
    for (const p of outline) expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
    const light = widthAt(outline, 140);
    const heavy = widthAt(outline, 260);
    expect(heavy).toBeGreaterThan(light * 1.8);
    expect(heavy).toBeGreaterThan(4);
    expect(light).toBeLessThan(4);
    // The outline stays with the stroke.
    for (const p of outline) {
      expect(p[0]).toBeGreaterThan(90);
      expect(p[0]).toBeLessThan(305);
      expect(Math.abs(p[1] - 200)).toBeLessThan(6);
    }
  });

  it('makes the outline thicker for a thicker pen, the same shape at any zoom', () => {
    const pressure = pts.map(() => 0.5);
    const flat: Point[] = pts.map((p) => [p[0], 200]);
    const thin = inkOutline(pts, pressure, 2);
    expect(widthAt(inkOutline(flat, pressure, 6), 190)).toBeGreaterThan(
      widthAt(inkOutline(flat, pressure, 2), 190) * 2,
    );
    // At pressure one half the stroke is as wide as the pen.
    expect(widthAt(inkOutline(flat, pressure, 6), 190)).toBeCloseTo(6, 0);
    // Zoomed in twice, with a pen twice as wide, the outline is the same drawing twice the size.
    const zoomed = inkOutline(
      pts.map((p): Point => [p[0] * 2, p[1] * 2]),
      pressure,
      4,
    );
    expect(zoomed).toHaveLength(thin.length);
    zoomed.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(thin[i]![0] * 2, 6);
      expect(p[1]).toBeCloseTo(thin[i]![1] * 2, 6);
    });
  });

  it('reads a stroke’s width, falling back to the standard pen', () => {
    expect(inkWidth({})).toBe(3.2);
    expect(inkWidth({ width: 6 })).toBe(6);
    expect(inkWidth({ width: -1 })).toBe(3.2);
    expect(inkWidth({ width: 500 })).toBe(3.2);
    expect(INK_WIDTHS.map((w) => w.width)).toEqual([2, 3.2, 6]);
  });

  it('draws and hits pressure ink on the overlay', () => {
    const ink: InkItem = {
      id: 'k1',
      kind: 'ink',
      talc,
      pts: pts.map((p) => projection.unproject(p)),
      pressure: pts.map((_, i) => 0.2 + (i / 30) * 0.7),
      colour: '#101012',
      width: 6,
    };
    const svg = renderScene(scene([ink]))[0]!.svg;
    expect(svg).toContain('fill="#101012"');
    expect(hitTest(scene([ink]), pts[15]!, { tolerance: 4 })?.id).toBe('k1');
    expect(hitTest(scene([ink]), [pts[15]![0], pts[15]![1] + 40], { tolerance: 4 })).toBeNull();
    // An old stroke with no pressure draws as a line.
    const { pressure: _none, width: _w, ...old } = ink;
    expect(renderScene(scene([old]))[0]!.svg).toContain('stroke-width="3.2"');
  });
});

describe('text labels', () => {
  const at: LonLat = projection.unproject([500, 350]);
  const label: LabelItem = { id: 'l1', kind: 'label', talc, text: 'Dead ground', at };

  it('reads size and turn, with sensible fallbacks', () => {
    expect(labelSize({})).toBe(12);
    expect(labelSize({ size: 20 })).toBe(20);
    expect(labelSize({ size: 2000 })).toBe(12);
    expect(labelRot({})).toBe(0);
    expect(labelRot({ rot: -30 })).toBe(-30);
    expect(labelRot({ rot: Number.NaN })).toBe(0);
  });

  it('draws with its size, colour and turn', () => {
    const plain = renderScene(scene([label]))[0]!.svg;
    expect(plain).toContain('Dead ground');
    expect(plain).not.toContain('rotate(');
    const fancy = renderScene(scene([{ ...label, size: 20, colour: '#2f62d9', rot: 30 }]))[0]!.svg;
    expect(fancy).toContain('font-size="20"');
    expect(fancy).toContain('#2f62d9');
    expect(fancy).toContain('rotate(30');
  });

  it('is hit along its text even when turned', () => {
    const upright = { ...label, rot: 90, size: 14 };
    // Turned a quarter, the text runs down the page: a point below the middle is on it.
    expect(hitTest(scene([upright]), [500, 385], { tolerance: 4 })?.id).toBe('l1');
    expect(hitTest(scene([upright]), [535, 350], { tolerance: 4 })).toBeNull();
    expect(hitTest(scene([label]), [535, 350], { tolerance: 4 })?.id).toBe('l1');
    expect(hitTest(scene([label]), [500, 385], { tolerance: 4 })).toBeNull();
  });

  it('turns with the handle above it and settles on level', () => {
    const kind = itemKind('label')!;
    const turn = (x: number, y: number): LabelItem =>
      kind.reshape!(label, {
        index: 0,
        kind: 'vertex',
        to: projection.unproject([x, y]),
        projection,
      }) as LabelItem;
    expect(turn(560, 350).rot).toBe(90);
    expect(turn(440, 350).rot).toBe(-90);
    expect(turn(540, 310).rot).toBe(45);
    // Close to straight up: no turn at all, and no `rot` left on the item.
    expect('rot' in turn(502, 300)).toBe(false);
    expect('rot' in turn(500, 300)).toBe(false);
  });

  it('resizes with the handle at its corner, within limits', () => {
    const kind = itemKind('label')!;
    const size = (x: number, y: number): number =>
      (
        kind.reshape!(label, {
          index: 1,
          kind: 'vertex',
          to: projection.unproject([x, y]),
          projection,
        }) as LabelItem
      ).size!;
    expect(size(600, 380)).toBeGreaterThan(size(560, 365));
    expect(size(501, 351)).toBe(8);
    expect(size(5000, 5000)).toBe(72);
    // Its two handles are where the highlight draws them, and a locked label has none.
    const ctx = { ...scene([label]), selection: new Set(['l1']), scale: 1 } as never;
    expect(kind.handles!(label, ctx)).toHaveLength(2);
    expect(kind.handles!({ ...label, locked: true }, ctx)).toEqual([]);
  });
});

describe('range presets', () => {
  it('starts with neutral examples', () => {
    expect(parsePresets(undefined)).toEqual(EXAMPLE_PRESETS);
    expect(parsePresets('')).toEqual(EXAMPLE_PRESETS);
    expect(parsePresets('not json')).toEqual(EXAMPLE_PRESETS);
    expect(parsePresets('{"a":1}')).toEqual(EXAMPLE_PRESETS);
    for (const preset of EXAMPLE_PRESETS) expect(preset.name).toMatch(/^(Short|Medium|Long)$/);
  });

  it('reads the user’s own, tidying what it finds', () => {
    const saved = JSON.stringify([
      { name: 'Mortars', radii: [5600, 100, -4, 'x', 3000, 7000, 9000] },
      { name: 7, radii: [1] },
      null,
      { name: 'None', radii: [] },
    ]);
    expect(parsePresets(saved)).toEqual([
      { name: 'Mortars', radii: [100, 3000, 5600, 7000] },
      { name: 'None', radii: [] },
    ]);
    expect(parsePresets('[]')).toEqual([]);
  });

  it('reads radii typed as text', () => {
    expect(parseRadii('300, 600')).toEqual([300, 600]);
    expect(parseRadii('1.5km 3 km 800m')).toEqual([800, 1500, 3000]);
    expect(parseRadii('')).toEqual([]);
    expect(parseRadii('abc')).toEqual([]);
    expect(parseRadii('1 2 3 4 5 6')).toEqual([1, 2, 3, 4]);
  });

  it('sets a ring’s radii, keeping its other properties', () => {
    expect(ringProps({ r1: 1, r2: 2, r3: 3, side: 'hostile' }, [500, 900])).toEqual({
      r1: 500,
      r2: 900,
      side: 'hostile',
    });
    expect(ringProps(undefined, [100])).toEqual({ r1: 100 });
  });
});

describe('what a Talc Pack carries', () => {
  it('has the drawing of every point graphic on the board', () => {
    const drawn: string[] = [];
    const source: SymbolSource = (subject) => {
      drawn.push(subject.sidc);
      return MISSING_SYMBOL;
    };
    const items = [make('checkpoint', { name: '7' }), make('point-target'), make('task-block')];
    const table = packSymbols({ ...empty, items }, source);
    expect(Object.keys(table).sort()).toEqual(
      [symbolKey(graphicSymbol(items[0]!)!), symbolKey(graphicSymbol(items[1]!)!)].sort(),
    );
    expect(drawn).toHaveLength(2);
  });
});
