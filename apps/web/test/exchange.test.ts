import { expect, it, describe } from 'vitest';
import { createBoard, loadSymbolTable, parseBoard, seedBoard } from '@talcmap/core';
import { strToU8, zipSync } from 'fflate';
import '../src/features/exchange/index.js';
import { coordinate, importMarks, overlayText } from '../src/features/exchange/read.js';
import { writeOverlay } from '../src/features/exchange/write.js';
import { exporter, importTypes } from '../src/io/registry.js';
import type { ExportContext } from '../src/io/registry.js';
import { blankBasemap } from '../src/map/basemaps.js';
import { MISSING_SYMBOL } from '../src/overlay/index.js';

function context(): ExportContext {
  const board = seedBoard();
  board.title = 'A & B <North>';
  board.items.push({
    kind: 'label',
    talc: board.active,
    id: 'TEST',
    at: [-1.5, 50.25],
    text: '<Study> & review',
  });
  board.talcs.push({ id: 'hidden', name: 'Private', on: false });
  board.items.push({ kind: 'label', talc: 'hidden', id: 'SECRET', at: [0, 0], text: 'SECRET' });
  return {
    board,
    phaseId: 'p0',
    basemap: blankBasemap(board),
    projection: null,
    options: {},
    symbols: () => MISSING_SYMBOL,
  };
}

describe('exchange files', () => {
  it('registers the file types and identifies partial formats', () => {
    expect(importTypes().flatMap((t) => t.extensions)).toEqual(
      expect.arrayContaining(['.kml', '.kmz', '.gpx', '.milxly', '.milxlyz', '.nvg']),
    );
    expect(exporter('milx')?.tag).toContain('partial');
    expect(exporter('nvg')?.tag).toContain('partial');
  });
  it('writes KML longitude first with talcs and codes, escaping untrusted text', async () => {
    const output = await exporter('kml')!.run(context());
    expect(output.name).toBe('a-b-north.kml');
    expect(output.data).toContain('<coordinates>-1.5,50.25</coordinates>');
    expect(output.data).toContain('<Data name="sidc">');
    expect(output.data).toContain('<name>&lt;Study&gt; &amp; review</name>');
    expect(output.data).toContain('<Folder>');
    expect(output.data).toContain('<Polygon>');
    expect(output.data).not.toContain('SECRET');
  });
  it('orders GPX waypoints before tracks even on mixed boards', async () => {
    const result = await writeOverlay(context(), 'gpx');
    const doc = result.data as string;
    expect(doc).toContain('<wpt lat="50.25" lon="-1.5">');
    expect(doc.lastIndexOf('</wpt>')).toBeLessThan(doc.indexOf('<trk>'));
    expect(doc).toContain('<trkpt lat="');
    expect(doc).not.toContain('SECRET');
  });
  it('uses GPX decimals at the equator and antimeridian', async () => {
    const ctx = context();
    ctx.board.items = [
      { kind: 'label', id: 'i1', talc: ctx.board.active, text: 'Point', at: [180, 0.0000001] },
    ];
    const { data } = await writeOverlay(ctx, 'gpx');
    expect(data).toContain('<wpt lat="0.0000001" lon="-180">');
  });
  it('writes grouped NVG shapes and unit symbol codes', async () => {
    const { data } = await writeOverlay(context(), 'nvg');
    expect(data).toContain('xmlns="https://tide.act.nato.int/schemas/2012/10/nvg"');
    expect(data).toContain('symbol="2525c:SFGPUCIZ--AE---"');
    expect(data).toContain('x="-1.5" y="50.25"');
    expect(data).not.toContain('SECRET');
  });
  it('writes a compressed WGS84 MilX layer with nested XML, flagging omissions', async () => {
    const { data, omitted } = await writeOverlay(context(), 'milx');
    expect(omitted).toBeGreaterThan(0);
    const doc = overlayText(new Uint8Array(await (data as Blob).arrayBuffer()));
    expect(doc).toContain('<Name>A &amp; B &lt;North&gt;</Name>');
    expect(doc).toContain('<CoordSystemType>WGS84</CoordSystemType>');
    expect(doc).toContain('&lt;Symbol ID=&quot;SFGPUCIZ--AE---&quot;');
    expect(doc).toContain('GFGPOLAGS------');
    expect(doc).not.toContain('SECRET');
  });
  it('never writes a blank file when nothing is visible', async () => {
    await expect(writeOverlay({ ...context(), board: createBoard() }, 'kml')).rejects.toThrow(
      'No marks',
    );
  });
  it('extracts only XML members and rejects missing and oversized content', () => {
    expect(overlayText(zipSync({ 'thumb.png': strToU8('x'), 'doc.kml': strToU8('<kml/>') }))).toBe(
      '<kml/>',
    );
    expect(() => overlayText(zipSync({ 'thumb.png': strToU8('x') }))).toThrow('no KML');
    expect(() => overlayText(new Uint8Array(12 * 1024 * 1024 + 1))).toThrow('12 MB');
  });
  it('rejects malformed positions rather than plotting them at zero', () => {
    expect(coordinate('-1.2', '51')).toEqual([-1.2, 51]);
    for (const x of ['', '   ', '181', 'NaN', '0x12']) expect(() => coordinate(x, '0')).toThrow();
    expect(() => coordinate('0', '91')).toThrow();
  });
  it('creates a valid world board with new layers, typed marks and correctly oriented axes', async () => {
    const doc = importMarks(
      'Overlay',
      [
        { name: 'A', layer: 'Units', sidc: 'SFGPUCIZ---E---', pts: [[0, 51]] },
        {
          name: 'Perimeter',
          layer: 'Survey',
          pts: [
            [0, 51],
            [1, 51],
            [1, 52],
            [0, 51],
          ],
          area: true,
        },
        {
          name: 'Track',
          layer: 'Survey',
          pts: [
            [0, 50],
            [0, 51],
          ],
        },
        {
          name: 'Main',
          layer: 'Units',
          sidc: 'GFGPOLAGM------',
          pts: [
            [3, 51],
            [1, 51],
            [2.8, 51.1],
          ],
          tactical: true,
        },
        { name: 'Site', layer: 'Survey', pts: [[2, 50]] },
      ],
      await loadSymbolTable(),
    );
    expect(parseBoard(JSON.stringify(doc)).basemap.kind).toBe('world');
    expect(doc.talcs.map((t) => t.name)).toEqual(['Units', 'Survey']);
    expect(doc.items[0]).toMatchObject({ kind: 'unit', designation: 'A', pos: { p0: [0, 51] } });
    expect(doc.items[1]).toMatchObject({
      type: 'polygon',
      pts: [
        [0, 51],
        [1, 51],
        [1, 52],
      ],
    });
    expect(doc.items[2]).toMatchObject({ type: 'polyline' });
    expect(doc.items[3]).toMatchObject({
      type: 'axis-main',
      pts: [
        [1, 51],
        [3, 51],
        [2.8, 51.1],
      ],
    });
    expect(doc.items[4]).toMatchObject({ kind: 'label', text: 'Site', at: [2, 50] });
  });
});
