// The overlay renderer: projection maths, geometry, the scene and hit-testing. No DOM.

import {
  addGraphic,
  createBoard,
  addUnit,
  descriptorToSidc,
  seedBoard,
  toggleTalc,
  trainingAreaBounds,
} from '@talcmap/core';
import type { Board, GraphicItem, LonLat, UnitItem } from '@talcmap/core';
import { describe, expect, it } from 'vitest';
import '../src/features/units/render.js';
import '../src/features/control-measures/render.js';
import '../src/features/chinagraph/render.js';
import '../src/features/labels/render.js';
import {
  MISSING_SYMBOL,
  axisShape,
  cachedSymbols,
  clampView,
  distToPolyline,
  distToSegment,
  esc,
  fitSymbol,
  fitView,
  graphicDefs,
  hitTest,
  itemKinds,
  mercatorProjection,
  panView,
  pathLength,
  pointInPolygon,
  renderScene,
  sceneToSvg,
  screenScale,
  symbolKey,
  tableSymbols,
  thin,
  viewBounds,
  zoomView,
} from '../src/overlay/index.js';
import type { SceneInput, SymbolSource } from '../src/overlay/index.js';

const symbols: SymbolSource = () => MISSING_SYMBOL;
const bounds = trainingAreaBounds();
const view = fitView(bounds, 1000, 700);
const projection = mercatorProjection(view, 1000, 700);

function input(board: Board, extra: Partial<SceneInput> = {}): SceneInput {
  return { board, projection, phase: { phase: board.phases[0]!.id }, symbols, ...extra };
}

describe('projection', () => {
  it('round-trips positions and puts the centre in the middle', () => {
    const p: LonLat = [(bounds[0] + bounds[2]) / 2 + 0.01, (bounds[1] + bounds[3]) / 2 - 0.004];
    const xy = projection.project(p);
    const back = projection.unproject(xy);
    expect(back[0]).toBeCloseTo(p[0], 9);
    expect(back[1]).toBeCloseTo(p[1], 9);
    const centre = projection.project(view.centre);
    expect(centre[0]).toBeCloseTo(500, 6);
    expect(centre[1]).toBeCloseTo(350, 6);
  });

  it('fits bounds inside the view with a margin', () => {
    const tl = projection.project([bounds[0], bounds[3]]);
    const br = projection.project([bounds[2], bounds[1]]);
    expect(tl[0]).toBeGreaterThanOrEqual(0);
    expect(tl[1]).toBeGreaterThanOrEqual(0);
    expect(br[0]).toBeLessThanOrEqual(1000);
    expect(br[1]).toBeLessThanOrEqual(700);
    // One of the two directions is filled to within the margin.
    const fill = Math.max((br[0] - tl[0]) / 1000, (br[1] - tl[1]) / 700);
    expect(fill).toBeGreaterThan(0.94);
    expect(fill).toBeLessThanOrEqual(1);
  });

  it('measures the ground: the Training Area is 10 km across', () => {
    const tl = projection.project([bounds[0], bounds[1]]);
    const br = projection.project([bounds[2], bounds[1]]);
    const metres = (br[0] - tl[0]) * projection.metresPerPixel();
    expect(metres).toBeGreaterThan(9900);
    expect(metres).toBeLessThan(10100);
  });

  it('pans by pixels and zooms around a fixed point', () => {
    const anchor: [number, number] = [220, 610];
    const under = projection.unproject(anchor);
    const zoomed = mercatorProjection(zoomView(projection, 2, anchor), 1000, 700);
    expect(zoomed.zoom).toBeCloseTo(projection.zoom + 1, 9);
    const again = zoomed.project(under);
    expect(again[0]).toBeCloseTo(anchor[0], 6);
    expect(again[1]).toBeCloseTo(anchor[1], 6);

    const panned = mercatorProjection(panView(projection, 40, -25), 1000, 700);
    const moved = panned.project(under);
    expect(moved[0]).toBeCloseTo(anchor[0] + 40, 6);
    expect(moved[1]).toBeCloseTo(anchor[1] - 25, 6);
  });

  it('clamps zoom and centre to limits', () => {
    const limits = { minZoom: 10, maxZoom: 14, bounds };
    expect(clampView({ centre: [bounds[2] + 1, bounds[3] + 1], zoom: 30 }, limits)).toEqual({
      centre: [bounds[2], bounds[3]],
      zoom: 14,
    });
    expect(zoomView(projection, 1e6, [0, 0], limits).zoom).toBe(14);
    const b = viewBounds(projection);
    expect(b[0]).toBeLessThan(b[2]);
    expect(b[1]).toBeLessThan(b[3]);
  });
});

describe('geometry', () => {
  it('measures distances to segments and polylines', () => {
    expect(distToSegment([5, 5], [0, 0], [10, 0])).toBe(5);
    expect(distToSegment([-3, 4], [0, 0], [10, 0])).toBe(5);
    expect(distToSegment([1, 1], [2, 2], [2, 2])).toBeCloseTo(Math.SQRT2, 9);
    const line: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
    ];
    expect(distToPolyline([12, 5], line)).toBe(2);
    expect(distToPolyline([5, 10], line)).toBe(5);
    expect(distToPolyline([5, 10], line, true)).toBeCloseTo(Math.SQRT1_2 * 5, 6);
    expect(pathLength(line)).toBe(20);
  });

  it('tells inside from outside a polygon', () => {
    const ring: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    expect(pointInPolygon([5, 5], ring)).toBe(true);
    expect(pointInPolygon([15, 5], ring)).toBe(false);
  });

  it('thins a crowded stroke but keeps its ends', () => {
    const pts = Array.from({ length: 50 }, (_, i) => [i * 0.5, 0] as [number, number]);
    const out = thin(pts, 3);
    expect(out.length).toBeLessThan(12);
    expect(out[0]).toEqual(pts[0]);
    expect(out[out.length - 1]).toEqual(pts[pts.length - 1]);
  });

  it('builds an axis-of-advance outline with an arrowhead', () => {
    const shape = axisShape([
      [0, 0],
      [100, 0],
      [200, 40],
    ]);
    expect(shape.outline.length).toBeGreaterThan(6);
    // The tip is the last point of the line.
    expect(shape.outline.some((p) => Math.hypot(p[0] - 200, p[1] - 40) < 0.001)).toBe(true);
  });

  it('scales marks down in a narrow view', () => {
    expect(screenScale(1400)).toBe(1);
    expect(screenScale(600)).toBe(0.6);
    expect(screenScale(200)).toBe(0.6);
  });
});

describe('symbols', () => {
  it('keys a drawing by everything that changes how it looks', () => {
    const a = { sidc: '10031000141211020000', designation: '2', higher: 'B Coy' };
    expect(symbolKey(a)).toBe(symbolKey({ ...a }));
    expect(symbolKey(a)).not.toBe(symbolKey({ ...a, designation: '3' }));
    expect(symbolKey(a)).not.toBe(symbolKey({ ...a, mods: { reinforced: true } }));
  });

  it('caches drawings and reads them from a table', () => {
    let calls = 0;
    const source = cachedSymbols(() => {
      calls++;
      return MISSING_SYMBOL;
    });
    const unit = { sidc: 'x', designation: '', higher: '' };
    source(unit);
    source(unit);
    expect(calls).toBe(1);
    const image = { ...MISSING_SYMBOL, width: 99 };
    const table = tableSymbols({ [symbolKey(unit)]: image });
    expect(table(unit)).toBe(image);
    expect(table({ ...unit, designation: 'nope' })).toBe(MISSING_SYMBOL);
  });

  it('fits a drawing in a box', () => {
    const markup = fitSymbol(MISSING_SYMBOL, 90);
    expect(markup).toContain('<svg');
    expect(markup).toContain('width="90.0"');
    expect(markup).toContain('height="60.0"');
  });
});

describe('scene', () => {
  const board = seedBoard();

  it('has the built-in kinds and graphic types registered', () => {
    expect(
      itemKinds()
        .map((k) => k.kind)
        .sort(),
    ).toEqual(['graphic', 'ink', 'label', 'unit']);
    expect(
      graphicDefs()
        .map((g) => g.type)
        .sort(),
    ).toEqual(['axis', 'boundary', 'objective', 'phase-line', 'start-line']);
  });

  it('draws every visible item once, areas under lines under units', () => {
    const nodes = renderScene(input(board));
    const keys = nodes.map((n) => n.key);
    expect(new Set(keys).size).toBe(keys.length);
    const shown = board.items.filter((i) => {
      const from = board.phases.findIndex((p) => p.id === (i as { from?: string }).from);
      return i.kind === 'unit' ? !!(i as UnitItem).pos[board.phases[0]!.id] : from <= 0;
    });
    for (const item of shown) expect(keys).toContain(`i:${item.id}`);
    const at = (id: string): number => keys.indexOf(`i:${id}`);
    const objective = board.items.find((i) => i.kind === 'graphic' && i.type === 'objective')!;
    const line = board.items.find((i) => i.kind === 'graphic' && i.type === 'phase-line')!;
    const unit = board.items.find((i) => i.kind === 'unit' && (i as UnitItem).pos['p0'])!;
    expect(at(objective.id)).toBeGreaterThanOrEqual(0);
    expect(at(objective.id)).toBeLessThan(at(line.id));
    expect(at(line.id)).toBeLessThan(at(unit.id));
    expect(sceneToSvg(nodes)).toContain('PL RED');
  });

  it('leaves out hidden talcs and filtered items', () => {
    const unit = board.items.find((i) => i.kind === 'unit') as UnitItem;
    const hidden = toggleTalc(board, unit.talc, false);
    const keys = renderScene(input(hidden)).map((n) => n.key);
    expect(keys).not.toContain(`i:${unit.id}`);
    const only = renderScene(input(board, { filter: (i) => i.kind === 'graphic' }));
    expect(only.every((n) => !n.key.startsWith(`i:${unit.id}`))).toBe(true);
    expect(only.length).toBeGreaterThan(0);
  });

  it('keeps unit captions relative to their anchors during a pan and lets the name select its unit', () => {
    const unit = board.items.find((i) => i.kind === 'unit' && i.designation === '2') as UnitItem;
    const only = { ...board, items: [unit] };
    const scene = input(only);
    const drawing = renderScene(scene)[0]!;
    const [x, y] = projection.project(unit.pos[board.phases[0]!.id]!);
    expect(drawing.svg).toContain('>2</text>');
    expect(drawing.svg).toContain('>B Coy</text>');
    // Conventional ID on the left, formation on the right. Both pick the unit.
    expect(hitTest(scene, [x - 29, y + 7], { tolerance: 0 })?.id).toBe(unit.id);
    expect(hitTest(scene, [x + 31, y + 7], { tolerance: 0 })?.id).toBe(unit.id);
    const panned = mercatorProjection(panView(projection, 40, -25), 1000, 700);
    const after = renderScene({ ...scene, projection: panned })[0]!;
    expect(after.transform).not.toEqual(drawing.transform);
    expect(after.svg).toEqual(drawing.svg);
  });

  it('drops a spot height under a unit without moving it, and restores it when the talc is hidden', () => {
    const unit = board.items.find((i) => i.kind === 'unit' && i.designation === '2') as UnitItem;
    const only = { ...board, items: [unit] };
    const at = unit.pos[board.phases[0]!.id]!;
    const baseLabels = [{ at, text: '128', colour: '#888', size: 10, weight: 500, dot: true }];
    const labels = (b: Board) =>
      renderScene(input(b, { baseLabels })).find((n) => n.key === 'base-labels')!.svg;
    expect(labels(only)).toBe('');
    expect(labels(toggleTalc(only, unit.talc, false))).toContain('>128</text>');
  });

  it('draws trails only once a unit has moved', () => {
    const p0 = renderScene(input(board)).map((n) => n.key);
    const p2 = renderScene(input(board, { phase: { phase: 'p2' } })).map((n) => n.key);
    expect(p0.some((k) => k.endsWith(':trail'))).toBe(false);
    expect(p2.some((k) => k.endsWith(':trail'))).toBe(true);
    // Trails lie under the units.
    const trail = p2.findIndex((k) => k.endsWith(':trail'));
    expect(trail).toBeLessThan(p2.indexOf(`i:${p2[trail]!.split(':')[1]!}`));
  });

  it('moves a unit along its path during a tween', () => {
    const unit = board.items.find(
      (i) => i.kind === 'unit' && (i as UnitItem).pos['p0'] && (i as UnitItem).pos['p1'],
    ) as UnitItem;
    const node = (t: number): string =>
      renderScene(input(board, { phase: { phase: 'p1', tween: { from: 'p0', t } } })).find(
        (n) => n.key === `i:${unit.id}`,
      )!.transform!;
    const a = projection.project(unit.pos['p0']!);
    const b = projection.project(unit.pos['p1']!);
    const xy = (transform: string): number[] =>
      /translate\(([-\d.]+)[ ,]([-\d.]+)\)/.exec(transform)!.slice(1).map(Number);
    const half = xy(node(0.5));
    expect(half[0]).toBeGreaterThan(Math.min(a[0], b[0]) - 0.6);
    expect(half[0]).toBeLessThan(Math.max(a[0], b[0]) + 0.6);
    expect(xy(node(0))[0]).toBeCloseTo(a[0], 0);
  });

  it('adds highlight and handles for the selection only when asked', () => {
    const line = board.items.find(
      (i) => i.kind === 'graphic' && i.type === 'phase-line',
    ) as GraphicItem;
    const none = renderScene(input(board));
    const plain = renderScene(input(board, { selection: [line.id] }));
    const edit = renderScene(input(board, { selection: [line.id], handles: true }));
    expect(none.some((n) => n.key === 'selection')).toBe(false);
    // The selection is the top-most node.
    expect(plain[plain.length - 1]!.key).toBe('selection');
    expect(plain[plain.length - 1]!.svg).not.toContain('<circle');
    const circles = edit[edit.length - 1]!.svg.match(/<circle/g) ?? [];
    // A control point for each point and a midpoint for each gap.
    expect(circles).toHaveLength(line.pts.length * 2 - 1);
  });

  it('escapes text that goes into markup', () => {
    expect(esc('<b a="1">&')).toBe('&lt;b a=&quot;1&quot;&gt;&amp;');
    expect(esc(null)).toBe('');
    let b = createBoard({ id: 'x' });
    b = addGraphic(b, {
      type: 'phase-line',
      name: '<script>',
      pts: [
        [bounds[0] + 0.01, bounds[1] + 0.01],
        [bounds[0] + 0.02, bounds[1] + 0.02],
      ],
    });
    const svg = sceneToSvg(renderScene(input(b)));
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });
});

describe('hit-testing', () => {
  const board = seedBoard();

  it('finds a unit under the pointer and nothing in open country', () => {
    const unit = board.items.find(
      (i) => i.kind === 'unit' && (i as UnitItem).designation === 'C',
    ) as UnitItem;
    const at = projection.project(unit.pos['p0']!);
    expect(hitTest(input(board), at)).toMatchObject({ id: unit.id, part: 'body' });
    expect(hitTest(input(board), [at[0] + 3, at[1] - 3])?.id).toBe(unit.id);
    const empty = projection.project([bounds[0] + 0.0005, bounds[3] - 0.0005]);
    expect(hitTest(input(board), empty)).toBeNull();
  });

  it('finds a line near its stroke, with more reach for a finger', () => {
    const line = board.items.find(
      (i) => i.kind === 'graphic' && i.type === 'phase-line',
    ) as GraphicItem;
    const a = projection.project(line.pts[0]!);
    const b = projection.project(line.pts[1]!);
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const only = (i: { id: string }): boolean => i.id === line.id;
    expect(hitTest(input(board), mid, { filter: only })?.id).toBe(line.id);
    const normal = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const off = (d: number): [number, number] => [
      mid[0] + ((b[1] - a[1]) / normal) * d,
      mid[1] - ((b[0] - a[0]) / normal) * d,
    ];
    expect(hitTest(input(board), off(14), { filter: only, tolerance: 6 })).toBeNull();
    expect(hitTest(input(board), off(14), { filter: only, tolerance: 18 })?.id).toBe(line.id);
  });

  it('prefers the handles of the selected item, control points before midpoints', () => {
    const line = board.items.find(
      (i) => i.kind === 'graphic' && i.type === 'phase-line',
    ) as GraphicItem;
    const scene = input(board, { selection: [line.id], handles: true });
    const v = projection.project(line.pts[1]!);
    expect(hitTest(scene, v, { handles: true })).toMatchObject({
      id: line.id,
      part: 'vertex',
      index: 1,
    });
    const a = projection.project(line.pts[0]!);
    const m: [number, number] = [(a[0] + v[0]) / 2, (a[1] + v[1]) / 2];
    const hit = hitTest(scene, m, { handles: true });
    expect(hit?.id).toBe(line.id);
    expect(['midpoint', 'body']).toContain(hit?.part);
    // Without the flag the same point is the body.
    expect(hitTest(scene, v)).toMatchObject({ part: 'body' });
  });

  it('hits an area inside its outline and skips items in a filter', () => {
    const objective = board.items.find(
      (i) => i.kind === 'graphic' && i.type === 'objective',
    ) as GraphicItem;
    const xs = objective.pts.map((p) => projection.project(p));
    const centre: [number, number] = [
      xs.reduce((s, p) => s + p[0], 0) / xs.length,
      xs.reduce((s, p) => s + p[1], 0) / xs.length,
    ];
    const graphicsOnly = (i: { kind: string }): boolean => i.kind === 'graphic';
    expect(hitTest(input(board), centre, { filter: graphicsOnly })?.id).toBeTruthy();
    expect(hitTest(input(board), centre, { filter: () => false })).toBeNull();
  });

  it('copes with a few hundred items', () => {
    let big = createBoard({ id: 'big' });
    const sidc = descriptorToSidc({ a: 'F', fn: 'inf', ech: 'pl' });
    for (let i = 0; i < 300; i++) {
      big = addUnit(big, {
        sidc,
        at: [bounds[0] + ((i % 20) + 1) * 0.004, bounds[1] + (Math.floor(i / 20) + 1) * 0.004],
        phase: big.phases[0]!.id,
      });
    }
    const nodes = renderScene(input(big));
    expect(nodes.filter((n) => n.key.startsWith('i:'))).toHaveLength(300);
    const last = big.items[big.items.length - 1] as UnitItem;
    expect(hitTest(input(big), projection.project(last.pos[big.phases[0]!.id]!))?.id).toBe(last.id);
  });
});
