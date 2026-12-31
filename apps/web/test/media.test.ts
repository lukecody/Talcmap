import { createBoard, distance } from '@talcmap/core';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { timeline } from '../src/features/media/animation.js';
import { pdfPage, sheetLayout } from '../src/features/media/pdf.js';
import { slideDeck } from '../src/features/media/slides.js';

describe('print at actual size', () => {
  for (const a3 of [true, false])
    for (const scale50 of [true, false]) {
      it(`represents the correct distance over 50 mm on A${a3 ? 3 : 4} at 1:${scale50 ? 50000 : 25000}`, () => {
        for (const latitude of [0, -23, 51, 72]) {
          const sheet = sheetLayout([-1, latitude], a3, scale50);
          expect([sheet.width, sheet.height]).toEqual(a3 ? [420, 297] : [297, 210]);
          const p = sheet.projection;
          const x = p.width / 2,
            y = p.height / 2;
          const px = (p.width / (sheet.width - 20)) * 50;
          const a = p.unproject([x - px / 2, y]),
            b = p.unproject([x + px / 2, y]);
          expect(distance(a, b)).toBeCloseTo(scale50 ? 2500 : 1250, 2);
        }
      });
    }
  it('points to the right object offsets even when the JPEG contains arbitrary bytes', async () => {
    const bytes = new Uint8Array([255, 216, 0, 194, 169, 0, 255, 217]);
    const pdf = pdfPage(new Blob([bytes]), 297, 210, 2970, 2100);
    const data = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
    expect(data).toContain('/MediaBox [0 0 841.8898 595.2756]');
    expect(data).toContain('/PrintScaling /None');
    expect(data).toContain(Buffer.from(bytes).toString('latin1'));
    const xref = Number(/startxref\n(\d+)/.exec(data)![1]);
    const entries = data.slice(xref).split('\n');
    expect(entries.slice(0, 2)).toEqual(['xref', '0 6']);
    for (let n = 1; n <= 5; n++) {
      const start = Number(entries[n + 2]!.slice(0, 10));
      expect(data.slice(start, start + 7)).toBe(`${n} 0 obj`);
    }
  });
});

describe('phase exports', () => {
  const board = createBoard({ title: 'Over <water> & land', phases: ['Depart', 'Arrive'] });
  board.phases[0]!.note = 'A & B\n<caption>' + String.fromCharCode(0);
  it('builds native slide text, escapes XML, includes every map and keeps the deck self-contained', async () => {
    const maps = [new Uint8Array([1, 2]), new Uint8Array([3, 4])];
    const deck = slideDeck(board, maps);
    const files = unzipSync(new Uint8Array(await deck.arrayBuffer()));
    const xml = (name: string) => strFromU8(files[name]!);
    expect(xml('ppt/presentation.xml').match(/<p:sldId /g)).toHaveLength(3);
    expect(xml('ppt/slides/slide1.xml')).toContain('Over &lt;water&gt; &amp; land');
    expect(xml('ppt/slides/slide2.xml')).toContain('<a:t>PHASE 0</a:t>');
    expect(xml('ppt/slides/slide2.xml')).toContain('<a:t>A &amp; B</a:t>');
    expect(xml('ppt/slides/slide2.xml')).toContain('<a:t>&lt;caption&gt;</a:t>');
    expect(xml('ppt/slides/slide3.xml')).toContain('Arrive');
    for (let i = 1; i <= 2; i++) {
      expect(files[`ppt/media/map${i}.jpg`]).toEqual(maps[i - 1]);
      expect(xml(`ppt/slides/_rels/slide${i + 1}.xml.rels`)).toContain(
        `Target="../media/map${i}.jpg"`,
      );
    }
    for (const path of Object.keys(files).filter((path) => path.endsWith('.rels'))) {
      expect(xml(path)).not.toContain('TargetMode="External"');
    }
    expect(() => slideDeck(board, [])).toThrow('no map');
  });
  it('keeps the same time for each phase including its moving frames', () => {
    const frames = [...timeline(board.phases, 6000)];
    expect(frames[0]).toEqual({ index: 0, delay: 6000 });
    expect(frames[1]?.tween).toEqual({ from: board.phases[0]!.id, t: 0.1 });
    expect(frames.at(-1)).toEqual({ index: 1, delay: 5100 });
    expect(frames.reduce((total, frame) => total + frame.delay, 0)).toBe(12000);
  });
});
