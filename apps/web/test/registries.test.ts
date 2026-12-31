// The extension points: each registry takes an entry and the app picks it up. These tests add
// things the way a feature module would, then check the built-ins are there too.

import { addGraphic, createBoard, graphicType, nextGraphicName, seedBoard } from '@talcmap/core';
import type { GraphicItem, Item } from '@talcmap/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/features/index.js';
import {
  command,
  commandEnabled,
  commands,
  matchesShortcut,
  registerCommand,
  runCommand,
  runShortcut,
  shortcutLabel,
} from '../src/app/commands.js';
import { registerSearchSource, runSearch, searchSources } from '../src/app/search.js';
import {
  boardWidgets,
  dialogDefs,
  headerActionList,
  inspectorFor,
  menuEntriesOf,
  registerBoardWidget,
  registerDialog,
  registerHeaderAction,
  registerInspector,
  registerMenuEntry,
  registerSidebarSection,
  showDialog,
  sidebarSections,
} from '../src/app/slots.js';
import { exporter, exporters, registerExporter } from '../src/io/registry.js';
import {
  basemapProvider,
  basemapProviders,
  blankBasemap,
  openBasemap,
  registerBasemapProvider,
} from '../src/map/basemaps.js';
import {
  LAT_LON,
  coordinateFormatter,
  coordinateFormatters,
  registerCoordinateFormatter,
} from '../src/map/formatters.js';
import { basemap } from '../src/map/view.js';
import {
  MISSING_SYMBOL,
  PLAIN_LINE,
  fitView,
  graphicDef,
  hitTest,
  itemKind,
  mercatorProjection,
  registerGraphic,
  registerItemKind,
  renderScene,
  resolveStyle,
  sceneToSvg,
} from '../src/overlay/index.js';
import { loadBoard } from '../src/state/board.js';
import { pin, selection, toolId, viewOnly } from '../src/state/ui.js';
import { activeTool, registerTool, setTool, tool, tools } from '../src/tools/registry.js';

const key = (init: Partial<KeyboardEvent> & { key: string }): KeyboardEvent =>
  ({
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    target: null,
    ...init,
  }) as KeyboardEvent;

afterEach(() => {
  viewOnly.value = false;
  setTool('select');
});

describe('commands', () => {
  it('registers, replaces by id, and runs only while enabled', () => {
    let ran = 0;
    let allowed = false;
    registerCommand({
      id: 'test.go',
      title: 'Go',
      group: 'Test',
      when: () => allowed,
      run: () => void ran++,
    });
    expect(command('test.go')?.title).toBe('Go');
    expect(commandEnabled('test.go')).toBe(false);
    expect(runCommand('test.go')).toBe(false);
    allowed = true;
    expect(runCommand('test.go')).toBe(true);
    expect(ran).toBe(1);
    const count = commands().length;
    registerCommand({ id: 'test.go', title: 'Go again', group: 'Test', run: () => void ran++ });
    expect(commands()).toHaveLength(count);
    expect(command('test.go')?.title).toBe('Go again');
    expect(runCommand('test.unknown')).toBe(false);
  });

  it('matches shortcuts the way people press them', () => {
    expect(matchesShortcut(key({ key: 'v' }), 'V')).toBe(true);
    // Caps lock or shift must not stop a plain letter.
    expect(matchesShortcut(key({ key: 'V', shiftKey: true }), 'V')).toBe(true);
    expect(matchesShortcut(key({ key: 'v', metaKey: true }), 'V')).toBe(false);
    expect(matchesShortcut(key({ key: 'z', metaKey: true }), 'Mod+Z')).toBe(true);
    expect(matchesShortcut(key({ key: 'z', ctrlKey: true }), 'Mod+Z')).toBe(true);
    expect(matchesShortcut(key({ key: 'z', ctrlKey: true, shiftKey: true }), 'Mod+Z')).toBe(false);
    expect(matchesShortcut(key({ key: 'Z', ctrlKey: true, shiftKey: true }), 'Shift+Mod+Z')).toBe(
      true,
    );
    expect(matchesShortcut(key({ key: 'ArrowRight' }), 'ArrowRight')).toBe(true);
    expect(matchesShortcut(key({ key: ' ' }), 'Space')).toBe(true);
    expect(matchesShortcut(key({ key: '/' }), '/')).toBe(true);
    expect(matchesShortcut(key({ key: '+' }), 'Plus')).toBe(true);
    expect(matchesShortcut(key({ key: 'z', altKey: true, ctrlKey: true }), 'Mod+Z')).toBe(false);
  });

  it('labels shortcuts for the platform', () => {
    expect(shortcutLabel(undefined)).toBe('');
    expect(shortcutLabel('V')).toBe('V');
    expect(['⌘Z', 'Ctrl+Z']).toContain(shortcutLabel('Mod+Z'));
    expect(['⇧⌘Z', 'Ctrl+Shift+Z', 'Shift+Ctrl+Z']).toContain(
      shortcutLabel(['Shift+Mod+Z', 'Mod+Y']),
    );
  });

  it('runs the command bound to a key, but not while typing unless the command says so', () => {
    const ran: string[] = [];
    registerCommand({
      id: 'test.j',
      title: 'J',
      group: 'Test',
      shortcut: 'J',
      run: () => void ran.push('j'),
    });
    registerCommand({
      id: 'test.anywhere',
      title: 'Anywhere',
      group: 'Test',
      shortcut: 'Mod+J',
      inFields: true,
      run: () => void ran.push('mod+j'),
    });
    expect(runShortcut(key({ key: 'j' }), false)).toBe(true);
    expect(runShortcut(key({ key: 'j' }), true)).toBe(false);
    expect(runShortcut(key({ key: 'j', ctrlKey: true }), true)).toBe(true);
    expect(runShortcut(key({ key: 'q', altKey: true }), false)).toBe(false);
    expect(ran).toEqual(['j', 'mod+j']);
  });

  it('has the documented shortcuts bound', () => {
    const bound = (id: string): string[] => {
      const s = command(id)?.shortcut;
      return typeof s === 'string' ? [s] : [...(s ?? [])];
    };
    expect(bound('tool.select')).toEqual(['V']);
    expect(bound('tool.unit')).toEqual(['U']);
    expect(bound('tool.line')).toEqual(['L']);
    expect(bound('tool.axis')).toEqual(['A']);
    expect(bound('tool.area')).toEqual(['O']);
    expect(bound('tool.ink')).toEqual(['P']);
    expect(bound('tool.measure')).toEqual(['M']);
    expect(bound('phase.next')).toContain('ArrowRight');
    expect(bound('phase.previous')).toContain('ArrowLeft');
    expect(bound('brief.toggle')).toEqual(['B']);
    expect(bound('key.open')).toEqual(['K']);
    expect(bound('view.fit')).toContain('F');
    expect(bound('edit.undo')).toEqual(['Mod+Z']);
    expect(bound('edit.redo')).toContain('Shift+Mod+Z');
    expect(bound('app.palette')).toEqual(['Mod+K']);
  });
});

describe('tools', () => {
  it('registers a tool with its command and shortcut, in toolbar order', () => {
    const calls: string[] = [];
    registerTool({
      id: 'test-stamp',
      label: 'Stamp',
      icon: 'plus',
      shortcut: 'T',
      order: 55,
      clearsSelection: true,
      onActivate: () => void calls.push('on'),
      onDeactivate: () => void calls.push('off'),
    });
    expect(tool('test-stamp')?.label).toBe('Stamp');
    const ids = tools().map((t) => t.id);
    expect(ids.indexOf('test-stamp')).toBeGreaterThan(ids.indexOf('select'));
    expect(command('tool.test-stamp')).toMatchObject({
      title: 'Stamp',
      group: 'Tools',
      shortcut: 'T',
    });

    selection.value = ['x'];
    pin.value = [0, 0];
    expect(runCommand('tool.test-stamp')).toBe(true);
    expect(toolId.value).toBe('test-stamp');
    expect(activeTool()?.id).toBe('test-stamp');
    expect(selection.value).toEqual([]);
    expect(pin.value).toBeNull();
    setTool('select');
    expect(calls).toEqual(['on', 'off']);
    setTool('no-such-tool');
    expect(toolId.value).toBe('select');
  });

  it('offers no editing tools to a viewer', () => {
    viewOnly.value = true;
    expect(commandEnabled('tool.unit')).toBe(false);
    expect(runCommand('tool.unit')).toBe(false);
    expect(toolId.value).toBe('select');
  });

  it('has the built-in tools', () => {
    expect(
      tools()
        .map((t) => t.id)
        .filter((id) => !id.startsWith('test-')),
    ).toEqual(['select', 'unit', 'line', 'axis', 'area', 'graphics', 'text', 'ink', 'measure']);
  });
});

describe('item kinds and graphic types', () => {
  const projection = mercatorProjection(fitView([0, 0, 0.1, 0.1], 800, 800), 800, 800);
  const scene = (board: ReturnType<typeof createBoard>) => ({
    board,
    projection,
    phase: { phase: board.phases[0]!.id },
    symbols: () => MISSING_SYMBOL,
  });

  it('adds a graphic type end to end: core knows it and the overlay draws and picks it', () => {
    registerGraphic({
      type: 'test-fence',
      name: 'Fence',
      description: 'A wire obstacle.',
      geometry: 'line',
      minPoints: 2,
      label: (name) => `FENCE ${name}`,
      names: ['ALPHA', 'BRAVO'],
      style: { colour: '#0a7d2c', width: 3 },
      icon: 'line',
      render: (_g, pts, ctx) =>
        `<polyline class="fence" points="${pts.map((p) => p.join(',')).join(' ')}" stroke="${ctx.style.colour}" stroke-width="${ctx.style.width}"/><text>${ctx.label}</text>`,
      outline: (_g, pts) => pts,
    });
    expect(graphicType('test-fence')?.name).toBe('Fence');
    expect(graphicDef('test-fence')?.icon).toBe('line');

    let board = createBoard({ id: 'g' });
    expect(nextGraphicName(board, 'test-fence')).toBe('ALPHA');
    board = addGraphic(board, {
      type: 'test-fence',
      pts: [
        [0.02, 0.02],
        [0.08, 0.02],
      ],
    });
    const fence = board.items[0] as GraphicItem;
    expect(fence.name).toBe('ALPHA');
    const svg = sceneToSvg(renderScene(scene(board)));
    expect(svg).toContain('class="fence"');
    expect(svg).toContain('stroke="#0a7d2c"');
    expect(svg).toContain('FENCE ALPHA');
    const a = projection.project([0.05, 0.02]);
    expect(hitTest(scene(board), a)?.id).toBe(fence.id);
    expect(hitTest(scene(board), [a[0], a[1] + 40])).toBeNull();
  });

  it('draws a type it does not know as a plain line and keeps it pickable', () => {
    let board = createBoard({ id: 'u' });
    board = addGraphic(board, {
      type: 'from-the-future',
      name: 'X',
      pts: [
        [0.02, 0.05],
        [0.08, 0.05],
      ],
    });
    expect(graphicDef('from-the-future')).toBeUndefined();
    const svg = sceneToSvg(renderScene(scene(board)));
    expect(svg).toContain('<path');
    expect(hitTest(scene(board), projection.project([0.05, 0.05]))?.id).toBe(board.items[0]!.id);
    expect(PLAIN_LINE.geometry).toBe('line');
  });

  it('skips items of a kind nobody registered, and draws them once somebody does', () => {
    const base = createBoard({ id: 'k' });
    const board = {
      ...base,
      items: [
        {
          id: 'z1',
          kind: 'test-pin',
          talc: base.talcs[0]!.id,
          at: [0.05, 0.05],
        } as unknown as Item,
      ],
    };
    expect(renderScene(scene(board))).toEqual([]);
    registerItemKind<Item & { at: [number, number] }>({
      kind: 'test-pin',
      z: 60,
      render: (item, ctx) => {
        const [x, y] = ctx.projection.project(item.at);
        return { svg: `<circle cx="${x}" cy="${y}" r="4"/>` };
      },
      hitTest: (item, point, tolerance, ctx) => {
        const [x, y] = ctx.projection.project(item.at);
        const d = Math.hypot(point[0] - x, point[1] - y);
        return d <= 4 + tolerance ? d : null;
      },
    });
    expect(itemKind('test-pin')).toBeDefined();
    expect(renderScene(scene(board)).map((n) => n.key)).toEqual(['i:z1']);
    expect(hitTest(scene(board), projection.project([0.05, 0.05]))?.id).toBe('z1');
  });

  it('resolves a style over the type default over the fallback', () => {
    expect(resolveStyle(undefined, undefined)).toEqual({
      colour: '#101012',
      width: 2,
      dash: null,
      fill: null,
    });
    expect(resolveStyle({ colour: '#f00' }, { width: 4, dash: [6, 4] })).toEqual({
      colour: '#f00',
      width: 4,
      dash: [6, 4],
      fill: null,
    });
  });
});

describe('basemap providers', () => {
  it('opens the Training Area through its provider', async () => {
    expect(basemapProviders().map((p) => p.kind)).toContain('training-area');
    const map = await openBasemap(seedBoard());
    expect(map.name).toBe('Training Area 4');
    expect(map.formatter).toBe('training-area');
    expect(map.attribution).toBe('');
    // Nothing in the style points at the network.
    expect(JSON.stringify(map.style)).not.toMatch(/https?:\/\//);
    expect((await map.snapshot()).kind).toBe('svg');
    expect((await map.search!('ash')).map((p) => p.name)).toContain('Ashcombe');
  });

  it('falls back to a blank sheet for a map this build cannot show, or one that fails', async () => {
    const board = { ...seedBoard(), basemap: { kind: 'test-tiles', url: 'x' } } as ReturnType<
      typeof seedBoard
    >;
    expect((await openBasemap(board)).name).toBe('No map');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    registerBasemapProvider({
      kind: 'test-tiles',
      name: 'Test tiles',
      open: () => {
        throw new Error('offline');
      },
    });
    expect((await openBasemap(board)).name).toBe('No map');
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
    registerBasemapProvider({
      kind: 'test-tiles',
      name: 'Test tiles',
      open: (_basemap, b) => ({ ...blankBasemap(b), name: 'Test tiles' }),
    });
    expect(basemapProvider('test-tiles')?.name).toBe('Test tiles');
    expect((await openBasemap(board)).name).toBe('Test tiles');
    // The blank sheet still frames the plan.
    const sheet = blankBasemap(board);
    expect(sheet.bounds[0]).toBeLessThan(sheet.bounds[2]);
    expect(sheet.formatter).toBe('latlon');
  });
});

describe('coordinate formatters', () => {
  it('falls back to latitude and longitude', () => {
    expect(coordinateFormatter(undefined)).toBe(LAT_LON);
    expect(coordinateFormatter('no-such')).toBe(LAT_LON);
    expect(LAT_LON.format([-0.12, 51.5])).toBe('51.50000, -0.12000');
    expect(LAT_LON.parse('51.5, -0.12')).toEqual([-0.12, 51.5]);
    expect(LAT_LON.parse('91, 0')).toBeNull();
    expect(LAT_LON.parse('hello')).toBeNull();
  });

  it('reads and writes Training Area grid references', () => {
    const grid = coordinateFormatter('training-area');
    expect(grid.prefix).toBe('Grid');
    const at = grid.parse('4521 3337')!;
    expect(grid.format(at)).toBe('4521 3337');
    expect(grid.format(at, 6)).toBe('452 333');
    expect(grid.format(at, 4)).toBe('45 33');
    expect(grid.parse('45213337')).toEqual(at);
    expect(grid.parse('nowhere')).toBeNull();
    expect(grid.format([10, 10])).toBe(grid.blank);
  });

  it('takes a new notation', () => {
    registerCoordinateFormatter({
      id: 'test-rev',
      name: 'Reversed',
      prefix: 'Rev',
      blank: '-',
      format: (p) => `${p[0]}|${p[1]}`,
      parse: () => null,
    });
    expect(coordinateFormatter('test-rev').format([1, 2])).toBe('1|2');
    expect(coordinateFormatters().map((f) => f.id)).toEqual(
      expect.arrayContaining(['latlon', 'training-area', 'test-rev']),
    );
  });
});

describe('exporters', () => {
  it('takes a new format and lists it in order', () => {
    registerExporter({
      id: 'test-txt',
      label: 'Text',
      description: 'The board name.',
      icon: 'file',
      order: 15,
      run: (ctx) => ({
        name: 'board.txt',
        type: { description: 'Text', mime: 'text/plain', extensions: ['.txt'] },
        data: ctx.board.title,
        message: 'Text saved',
      }),
    });
    expect(exporter('test-txt')?.label).toBe('Text');
    const ids = exporters().map((e) => e.id);
    expect(ids.indexOf('test-txt')).toBe(ids.indexOf('talc-pack') + 1);
  });
});

describe('shell slots', () => {
  const Nothing = (): null => null;

  it('holds the built-in dialogs, sections, header buttons, menu entries, inspectors and widgets', () => {
    expect(dialogDefs().map((d) => d.id)).toEqual(
      expect.arrayContaining(['phase', 'key', 'export', 'board-details', 'settings']),
    );
    expect(sidebarSections().map((s) => s.id)).toEqual(['talcs', 'phases']);
    expect(headerActionList().map((a) => a.command)).toEqual([
      'key.open',
      'brief.toggle',
      'share.copy-link',
      'export.open',
    ]);
    expect(menuEntriesOf('board').map((e) => e.command)).toEqual(
      expect.arrayContaining([
        'board.details',
        'board.home',
        'board.new',
        'board.open-file',
        'app.settings',
      ]),
    );
    for (const kind of ['unit', 'graphic', 'ink', 'label'])
      expect(inspectorFor(kind)).toBeDefined();
    expect(boardWidgets().map((w) => w.id)).toEqual(
      expect.arrayContaining(['marking', 'phase-bar', 'brief-caption', 'readout', 'attribution']),
    );
    // Every header button and menu entry names a command that exists.
    for (const a of headerActionList()) expect(command(a.command)).toBeDefined();
    for (const e of menuEntriesOf('board')) expect(command(e.command)).toBeDefined();
  });

  it('takes new entries, in order', () => {
    registerSidebarSection({ id: 'test-orbat', title: 'ORBAT', order: 15, Body: Nothing });
    expect(sidebarSections().map((s) => s.id)).toEqual(['talcs', 'test-orbat', 'phases']);
    registerCommand({ id: 'test.print', title: 'Print', group: 'File', run: () => undefined });
    registerHeaderAction({ command: 'test.print', icon: 'file', order: 1 });
    expect(headerActionList()[0]!.command).toBe('test.print');
    registerMenuEntry({ menu: 'test-menu', command: 'test.print', order: 2 });
    registerMenuEntry({ menu: 'test-menu', command: 'board.home', order: 1 });
    expect(menuEntriesOf('test-menu').map((e) => e.command)).toEqual(['board.home', 'test.print']);
    registerInspector({ kind: 'test-pin', heading: 'Pin', Body: Nothing });
    expect(inspectorFor('test-pin')?.heading).toBe('Pin');
    registerBoardWidget({ id: 'test-legend', order: 1, Component: Nothing });
    expect(boardWidgets().map((w) => w.id)).toContain('test-legend');
    registerDialog({ id: 'test-dialog', title: 'Test', render: () => null });
    expect(dialogDefs().map((d) => d.id)).toContain('test-dialog');
    expect(showDialog('no-such-dialog')).toBe(false);
  });
});

describe('search sources', () => {
  it('answers from every source, in source order', async () => {
    const board = seedBoard();
    loadBoard(board);
    basemap.value = await openBasemap(board);
    expect(searchSources().map((s) => s.id)).toEqual([
      'coordinates',
      'places',
      'items',
      'describe-unit',
    ]);

    expect((await runSearch('4521 3337'))[0]).toMatchObject({ label: 'Go to grid 4521 3337' });
    expect((await runSearch('ashc')).map((r) => r.label)).toContain('Ashcombe');
    const coy = await runSearch('4 RA');
    expect(coy.some((r) => r.label.includes('artillery battery'))).toBe(true);
    expect((await runSearch('red')).some((r) => r.label === 'Phase line RED')).toBe(true);
    const described = await runSearch('enemy tank platoon');
    expect(described[described.length - 1]!.label).toBe('Place: Enemy tank troop');
    expect(await runSearch('   ')).toEqual([]);
    expect(await runSearch('zzzz')).toEqual([]);
    expect((await runSearch('b', 3)).length).toBeLessThanOrEqual(3);
    basemap.value = null;
  });

  it('takes a new source, and carries on when one fails', async () => {
    registerSearchSource({
      id: 'test-first',
      order: 1,
      search: (q) => [{ label: `Echo ${q}`, detail: 'Test', run: () => undefined }],
    });
    registerSearchSource({
      id: 'test-broken',
      order: 2,
      search: () => {
        throw new Error('down');
      },
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const results = await runSearch('hello');
    expect(results[0]!.label).toBe('Echo hello');
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
