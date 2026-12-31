// The worked examples in docs/ARCHITECTURE.md (section 9, "In the editor"), run for real. If one
// of these needs changing, change the document too.

import {
  addGraphic,
  createBoard,
  isUnit,
  nextGraphicName,
  positionAt,
  seedBoard,
  showAllTalcs,
  spline,
  svgPath,
  toggleTalc,
  unitTitle,
} from '@talcmap/core';
import type { Bounds } from '@talcmap/core';
import { describe, expect, it } from 'vitest';
import '../src/features/index.js';
import {
  board,
  canEdit,
  command,
  edit,
  exporter,
  exporters,
  openBasemap,
  pointsTool,
  registerBasemapProvider,
  registerCommand,
  registerExporter,
  registerGraphic,
  registerMenuEntry,
  registerTool,
  runCommand,
  slug,
  tool,
} from '../src/api.js';
import { menuEntriesOf } from '../src/app/slots.js';
import { keyRows } from '../src/features/key/index.js';
import { milsymbolSource } from '../src/features/units/symbols.js';
import {
  fitView,
  hitTest,
  mercatorProjection,
  renderScene,
  sceneToSvg,
} from '../src/overlay/index.js';
import { loadBoard } from '../src/state/board.js';

describe('adding a graphic type end to end', () => {
  registerGraphic({
    type: 'assembly-area',
    name: 'Assembly area',
    description: 'Where a unit gathers and prepares before an operation.',
    geometry: 'area',
    minPoints: 3,
    smooth: true,
    label: (name) => `AA ${name}`,
    names: ['OAK', 'ELM', 'ASH'],
    style: { colour: '#101012', width: 2 },
    icon: 'area',
    render(_graphic, pts, ctx) {
      const line = spline(pts, true, 10);
      const cx = pts.reduce((sum, p) => sum + p[0], 0) / pts.length;
      const cy = pts.reduce((sum, p) => sum + p[1], 0) / pts.length;
      return (
        `<path d="${svgPath(line, true, 1)}" fill="none" stroke="${ctx.style.colour}" stroke-width="${ctx.style.width}"/>` +
        `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="12" font-weight="600">${ctx.label}</text>`
      );
    },
    outline: (_graphic, pts) => spline(pts, true, 10),
    fields: [{ kind: 'text', key: 'name', label: 'Name', maxLength: 24, upper: true }],
  });

  registerTool(
    pointsTool({
      id: 'assembly-area',
      label: 'Assembly area',
      icon: 'area',
      shortcut: 'G',
      order: 55,
      type: 'assembly-area',
      hint: 'Click around the area. Double-click or Enter to close it.',
    }),
  );

  it('gives a tool, a command, names, drawing, picking and a Key row', () => {
    expect(tool('assembly-area')?.label).toBe('Assembly area');
    expect(command('tool.assembly-area')?.shortcut).toBe('G');

    let doc = createBoard({ id: 'aa' });
    expect(nextGraphicName(doc, 'assembly-area')).toBe('OAK');
    doc = addGraphic(doc, {
      type: 'assembly-area',
      pts: [
        [0.02, 0.02],
        [0.06, 0.02],
        [0.04, 0.06],
      ],
    });
    const projection = mercatorProjection(fitView([0, 0, 0.08, 0.08], 600, 600), 600, 600);
    const scene = {
      board: doc,
      projection,
      phase: { phase: doc.phases[0]!.id },
      symbols: milsymbolSource('APP6'),
    };
    expect(sceneToSvg(renderScene(scene))).toContain('>AA OAK</text>');
    // An area is picked anywhere inside it.
    expect(hitTest(scene, projection.project([0.04, 0.03]))?.id).toBe(doc.items[0]!.id);
    expect(keyRows(doc).graphics.map((g) => g.name)).toEqual(['Assembly area']);
  });
});

describe('adding an exporter', () => {
  registerExporter({
    id: 'kml',
    label: 'KML',
    description: 'Units for this phase, for Google Earth.',
    icon: 'globe',
    order: 35,
    run(ctx) {
      const marks = ctx.board.items.filter(isUnit).flatMap((unit) => {
        const at = positionAt(ctx.board, unit, ctx.phaseId);
        return at
          ? [
              `<Placemark><name>${unitTitle(unit.sidc)}</name><Point><coordinates>${at[0]},${at[1]}</coordinates></Point></Placemark>`,
            ]
          : [];
      });
      return {
        name: `${slug(ctx.board.title)}.kml`,
        type: {
          description: 'KML',
          mime: 'application/vnd.google-earth.kml+xml',
          extensions: ['.kml'],
        },
        data: `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${marks.join('')}</Document></kml>`,
        message: 'KML saved',
      };
    },
  });

  it('sits between GeoJSON and the board file and writes the phase asked for', async () => {
    const ids = exporters().map((e) => e.id);
    expect(ids.indexOf('kml')).toBe(ids.indexOf('geojson') + 1);
    expect(ids.indexOf('kml')).toBe(ids.indexOf('talc') - 1);
    const doc = seedBoard();
    const result = await exporter('kml')!.run({
      board: doc,
      phaseId: 'p0',
      projection: null,
      basemap: await openBasemap(doc),
      symbols: milsymbolSource('APP6'),
      options: {},
    });
    expect(result.name).toBe('exercise-iron-kestrel.kml');
    const placed = doc.items.filter((i) => isUnit(i) && positionAt(doc, i, 'p0')).length;
    expect((result.data as string).match(/<Placemark>/g)).toHaveLength(placed);
  });
});

describe('adding a basemap provider', () => {
  registerBasemapProvider({
    kind: 'image',
    name: 'Picture of a map',
    open(basemap) {
      const { src, bounds, width, height } = basemap as unknown as {
        src: string;
        bounds: Bounds;
        width: number;
        height: number;
      };
      const [west, south, east, north] = bounds;
      return {
        name: 'Picture',
        style: {
          version: 8,
          sources: {
            sheet: {
              type: 'image',
              url: src,
              coordinates: [
                [west, north],
                [east, north],
                [east, south],
                [west, south],
              ],
            },
          },
          layers: [
            { id: 'paper', type: 'background', paint: { 'background-color': '#eceef1' } },
            { id: 'sheet', type: 'raster', source: 'sheet' },
          ],
        },
        bounds,
        maxZoom: 18,
        attribution: '',
        formatter: 'latlon',
        snapshot: () => ({ kind: 'image', src, width, height, bounds }),
      };
    },
  });

  it('opens boards of its kind', async () => {
    const doc = {
      ...seedBoard(),
      basemap: {
        kind: 'image',
        src: 'data:image/png;base64,AAAA',
        bounds: [-1.9, 51.1, -1.8, 51.2],
        width: 1000,
        height: 800,
      },
    } as unknown as ReturnType<typeof seedBoard>;
    const map = await openBasemap(doc);
    expect(map.name).toBe('Picture');
    expect(map.bounds).toEqual([-1.9, 51.1, -1.8, 51.2]);
    expect(await map.snapshot()).toMatchObject({ kind: 'image', width: 1000 });
  });
});

describe('adding a command', () => {
  registerCommand({
    id: 'talc.show-everything',
    title: 'Show every talc',
    group: 'Talcs',
    icon: 'eye',
    shortcut: 'Shift+Mod+H',
    when: canEdit,
    run: () => void edit((doc) => showAllTalcs(doc)),
  });
  registerMenuEntry({ menu: 'board', command: 'talc.show-everything', order: 45 });

  it('runs, and is in the menu', () => {
    const seed = seedBoard();
    loadBoard(toggleTalc(seed, seed.talcs[0]!.id, false));
    expect(board.value.talcs.every((t) => t.on)).toBe(false);
    expect(runCommand('talc.show-everything')).toBe(true);
    expect(board.value.talcs.every((t) => t.on)).toBe(true);
    expect(menuEntriesOf('board').map((e) => e.command)).toContain('talc.show-everything');
  });
});
