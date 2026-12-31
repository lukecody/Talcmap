// Files in and out: the Talc Pack payload and HTML, the board picture, the exporters and the
// importer, and the share-link codec.

import { parseBoard, seedBoard, seedV1, serialiseBoard, trainingAreaBounds } from '@talcmap/core';
import type { Board } from '@talcmap/core';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import '../src/features/index.js';
import {
  boardLink,
  decodeBoard,
  encodeBoard,
  fromBase64Url,
  toBase64Url,
} from '../src/features/share-link/codec.js';
import { milsymbolSource } from '../src/features/units/symbols.js';
import {
  PACK_VERSION,
  buildPack,
  embedSnippet,
  packHtml,
  packSymbols,
  readPack,
  scriptJson,
} from '../src/io/pack.js';
import { boardPicture, markingMarkup, pictureProjection } from '../src/io/picture.js';
import type { ExportContext } from '../src/io/registry.js';
import {
  exporter,
  exporters,
  importFile,
  importTypes,
  registerImporter,
  slug,
} from '../src/io/registry.js';
import { openBasemap } from '../src/map/basemaps.js';
import type { BasemapInstance } from '../src/map/basemaps.js';
import { symbolKey, tableSymbols } from '../src/overlay/index.js';
import type { StaticBase } from '../src/overlay/index.js';
import { textFile } from '../src/platform/memory.js';

const board = seedBoard();
const symbols = milsymbolSource('APP6');
let basemap: BasemapInstance;
let base: StaticBase;

beforeAll(async () => {
  basemap = await openBasemap(board);
  base = await basemap.snapshot();
});

function context(): ExportContext {
  return { board, phaseId: 'p1', projection: null, basemap, symbols, options: {} };
}

describe('Talc Pack', () => {
  const pack = (): ReturnType<typeof buildPack> =>
    buildPack({
      board,
      base,
      mapName: basemap.name,
      symbols,
      phaseId: 'p2',
      brief: true,
      formatter: basemap.formatter,
      maxZoom: basemap.maxZoom,
    });

  it('carries the board whole, the map as a picture and every symbol', () => {
    const payload = pack();
    expect(payload.v).toBe(PACK_VERSION);
    expect(payload.board).toEqual(board);
    expect(payload.phase).toBe('p2');
    expect(payload.brief).toBe(true);
    expect(payload.formatter).toBe('training-area');
    expect(payload.mapName).toBe('Training Area 4');
    expect(payload.base.kind).toBe('svg');
    expect(payload.base.bounds).toEqual(trainingAreaBounds());
    for (const item of board.items) {
      if (item.kind !== 'unit') continue;
      const unit = item as unknown as { sidc: string; designation: string; higher: string };
      expect(payload.symbols[symbolKey(unit)]?.svg).toContain('<svg');
      expect(
        payload.symbols[symbolKey({ sidc: unit.sidc, designation: '', higher: '' })],
      ).toBeTruthy();
    }
  });

  it('gives a viewer the same drawings without milsymbol', () => {
    const table = tableSymbols(packSymbols(board, symbols));
    const unit = board.items.find((i) => i.kind === 'unit') as unknown as Parameters<
      typeof symbols
    >[0];
    expect(table(unit)).toEqual(symbols(unit));
  });

  it('writes one HTML file and reads its payload back', () => {
    const payload = pack();
    const html = packHtml(payload, { js: 'console.log("</script>")', css: 'a{color:red}' });
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<title>Exercise IRON KESTREL · Talcmap</title>');
    expect(html).toContain('<style>a{color:red}</style>');
    // The viewer's own "</script>" cannot end its element early.
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(readPack(html)).toEqual(JSON.parse(JSON.stringify(payload)));
  });

  it('keeps awkward text inside the script element', () => {
    const nasty = { ...board, title: '</script><script>alert(1)</script>', sub: 'a b' };
    const html = packHtml({ ...pack(), board: nasty }, { js: '', css: '' });
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('<title>&lt;/script&gt;');
    expect(readPack(html)!.board.title).toBe(nasty.title);
    expect(readPack(html)!.board.sub).toBe('a b');
    expect(scriptJson('<')).toBe('"\\u003c"');
  });

  it('returns null for HTML that is not a pack', () => {
    expect(readPack('<html></html>')).toBeNull();
    expect(readPack('<script type="application/json" id="talc-pack">{oops</script>')).toBeNull();
    expect(readPack('<script type="application/json" id="talc-pack">[1]</script>')).toBeNull();
  });

  it('makes an embed snippet', () => {
    expect(embedSnippet('plan.html', 'A "plan"')).toBe(
      '<iframe src="plan.html" title="A &quot;plan&quot;" width="100%" height="620" style="border:0;border-radius:12px" loading="lazy"></iframe>',
    );
  });
});

describe('board picture', () => {
  it('draws the map, the plan for the phase and the marking as one SVG', () => {
    const projection = pictureProjection(trainingAreaBounds(), 800, 560);
    const marked: Board = { ...board, marking: { text: 'exercise' } };
    const svg = boardPicture({
      board: marked,
      base,
      projection,
      phaseId: 'p0',
      symbols,
      css: '@font-face{font-family:Geist}',
    });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560"')).toBe(
      true,
    );
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('@font-face{font-family:Geist}');
    expect(svg).toContain('PL RED');
    expect(svg).toContain('Ashcombe');
    expect(svg).toContain('>B Coy</text>');
    expect(svg).toContain('>4 RA</text>');
    expect(svg).toContain('>KESTREL</text>');
    expect(svg).toContain('>EXERCISE</text>');
    expect(svg).not.toMatch(/href="https?:/);
    const bare = boardPicture({
      board: marked,
      base,
      projection,
      phaseId: 'p0',
      symbols,
      labels: false,
      marking: false,
    });
    expect(bare).not.toContain('Ashcombe');
    expect(bare).not.toContain('>EXERCISE</text>');
    expect(bare).toContain('PL RED');
  });

  it('fits the bounds to the picture exactly', () => {
    const b = trainingAreaBounds();
    const projection = pictureProjection(b, 1000, 700);
    const tl = projection.project([b[0], b[3]]);
    const br = projection.project([b[2], b[1]]);
    expect(Math.min(tl[0], tl[1])).toBeCloseTo(0, 3);
    expect(Math.max(br[0] / 1000, br[1] / 700)).toBeCloseTo(1, 3);
  });

  it('draws no banner for a board with no marking', () => {
    expect(markingMarkup(board, 800)).toBe('');
    expect(
      markingMarkup({ ...board, marking: { text: 'Official', colour: '#2f62d9' } }, 800),
    ).toContain('#2f62d9');
  });
});

describe('exporters', () => {
  it('keeps the original formats in order as exporters are added', () => {
    const original = ['talc-pack', 'png', 'geojson', 'talc'];
    expect(
      exporters()
        .map((e) => e.id)
        .filter((id) => original.includes(id)),
    ).toEqual(original);
    expect(exporter('nope')).toBeUndefined();
  });

  it('writes a board file that parses back to the same board', async () => {
    const result = await exporter('talc')!.run(context());
    expect(result.name).toBe('exercise-iron-kestrel.talc');
    expect(result.type.extensions).toContain('.talc');
    expect(parseBoard(JSON.parse(result.data as string))).toEqual(board);
  });

  it('writes GeoJSON for the phase asked for', async () => {
    const result = await exporter('geojson')!.run(context());
    expect(result.name).toBe('exercise-iron-kestrel.geojson');
    const collection = JSON.parse(result.data as string) as {
      type: string;
      features: {
        geometry: { type: string; coordinates: unknown };
        properties: Record<string, unknown>;
      }[];
    };
    expect(collection.type).toBe('FeatureCollection');
    const types = new Set(collection.features.map((f) => f.geometry.type));
    expect(types.has('Point')).toBe(true);
    expect(types.has('LineString')).toBe(true);
    expect(types.has('Polygon')).toBe(true);
    const unit = board.items.find(
      (i) => i.kind === 'unit' && (i as { designation?: string }).designation === 'C',
    ) as unknown as {
      id: string;
      sidc: string;
      pos: Record<string, [number, number]>;
    };
    const feature = collection.features.find((f) => f.properties['id'] === unit.id)!;
    expect(feature.properties['sidc']).toBe(unit.sidc);
    expect(feature.geometry.coordinates).toEqual(unit.pos['p0']);
  });

  it('makes safe file names', () => {
    expect(slug('Exercise IRON KESTREL')).toBe('exercise-iron-kestrel');
    expect(slug('  Op: "Grey/Heron" №2 ')).toBe('op-grey-heron-2');
    expect(slug('???')).toBe('board');
  });
});

describe('importers', () => {
  it('opens a board file', async () => {
    const opened = await importFile(textFile('plan.talc', serialiseBoard(board)));
    expect(opened).toEqual(board);
    expect(importTypes().some((t) => t.extensions.includes('.talc'))).toBe(true);
  });

  it('migrates a board made by the prototype', async () => {
    const opened = await importFile(textFile('old.talc', JSON.stringify(seedV1())));
    expect(opened.v).toBe(2);
    expect(opened.title).toBe('Exercise IRON KESTREL');
    expect(opened.items).toHaveLength(board.items.length);

    const sample = readFileSync(
      new URL('../../../packages/core/test/fixtures/recce-patrol.v1.talc', import.meta.url),
      'utf8',
    );
    const patrol = await importFile(textFile('recce-patrol.talc', sample));
    expect(patrol.title).toBe('1 Section recce patrol');
    expect(patrol.items).toHaveLength(7);
    expect(patrol.phases).toHaveLength(3);
    expect(patrol.basemap.kind).toBe('training-area');
  });

  it('says plainly when a file is not a board', async () => {
    await expect(importFile(textFile('x.talc', 'not json'))).rejects.toThrow(
      'it is not a board file',
    );
    await expect(importFile(textFile('x.talc', '{"v":2}'))).rejects.toThrow();
  });

  it('keeps native boards first and reports the error for a matching overlay', async () => {
    expect(importTypes()[0]?.extensions).toContain('.talc');
    await expect(importFile(textFile('bad.kml', '<!DOCTYPE kml><kml/>'))).rejects.toThrow(
      'Embedded XML declarations',
    );
  });

  it('picks the importer by extension, then tries the rest', async () => {
    registerImporter({
      id: 'test-csv',
      label: 'CSV',
      types: [{ description: 'CSV', mime: 'text/csv', extensions: ['.csv'] }],
      run: async (file) => ({ ...board, title: `csv:${await file.text()}` }),
    });
    expect((await importFile(textFile('a.CSV', 'hello'))).title).toBe('csv:hello');
    // An unknown extension falls through every importer in turn.
    expect((await importFile(textFile('a.json', serialiseBoard(board)))).title).toBe(board.title);
  });
});

describe('share links', () => {
  it('round-trips bytes through base64url', () => {
    const bytes = new Uint8Array(256).map((_, i) => i);
    const text = toBase64Url(bytes);
    expect(text).toMatch(/^[\w-]+$/);
    expect(fromBase64Url(text)).toEqual(bytes);
    expect(fromBase64Url(toBase64Url(new Uint8Array([1])))).toEqual(new Uint8Array([1]));
  });

  it('round-trips a board through a link', async () => {
    const link = await boardLink('https://talcmap.example/app/#old', board);
    expect(link).toMatch(/^https:\/\/talcmap\.example\/app\/#board=z[\w-]+$/);
    expect(link.length).toBeLessThan(8000);
    expect(await decodeBoard(new URL(link).hash)).toEqual(board);
  });

  it('reads the uncompressed form and boards from the prototype', async () => {
    const plain = 'j' + toBase64Url(new TextEncoder().encode(serialiseBoard(board)));
    expect(await decodeBoard(`#board=${plain}`)).toEqual(board);
    const old = 'j' + toBase64Url(new TextEncoder().encode(JSON.stringify(seedV1())));
    expect((await decodeBoard(`board=${old}`))?.v).toBe(2);
  });

  it('returns null for anything else', async () => {
    expect(await decodeBoard('')).toBeNull();
    expect(await decodeBoard('#phase=2')).toBeNull();
    expect(await decodeBoard('#board=zAAAA')).toBeNull();
    expect(
      await decodeBoard('#board=j' + toBase64Url(new TextEncoder().encode('{"v":2}'))),
    ).toBeNull();
    expect(await decodeBoard(`#board=${(await encodeBoard(board)).slice(0, 40)}`)).toBeNull();
  });
});
