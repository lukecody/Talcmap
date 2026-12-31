// A small, self-contained OOXML presentation. The map is a picture, with native, editable
// PowerPoint text boxes for the title, phase name and caption. Nothing links to an external URL.
import type { Board } from '@talcmap/core';
import { strToU8, zipSync } from 'fflate';
import { canvasBlob } from '../../io/raster.js';
import type { ExportContext } from '../../io/registry.js';
import { fitted, renderer, surface } from './render.js';

const NS = 'http://schemas.openxmlformats.org';
const OFFICE = NS + '/officeDocument/2006/relationships';
const PKG = NS + '/package/2006';
const PRESENT = 'application/vnd.openxmlformats-officedocument.presentationml.';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NAMESPACES = `xmlns:p="${NS}/presentationml/2006/main" xmlns:a="${NS}/drawingml/2006/main" xmlns:r="${OFFICE}"`;
const W = 1280,
  H = 720,
  MAP_W = 936,
  MAP_H = 672;
const INK = '151719',
  GREY = '52585D',
  ACCENT = '235CCA';

// Coordinates use a 96 dpi slide grid. One inch is 914400 English Metric Units.
const emu = (px: number) => px * 9525;
const box = (x: number, y: number, w: number, h: number) =>
  `<a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`;
const fill = (colour: string) => `<a:solidFill><a:srgbClr val="${colour}"/></a:solidFill>`;

function clean(text: string): string {
  return text
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function textBox(
  id: number,
  name: string,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  pt: number,
  colour = INK,
  bold = false,
) {
  const paras = clean(text)
    .split(/\r?\n/)
    .map(
      (line) =>
        `<a:p><a:r><a:rPr lang="en-GB" sz="${pt * 100}" b="${bold ? 1 : 0}">${fill(colour)}<a:latin typeface="Arial"/></a:rPr><a:t>${line}</a:t></a:r></a:p>`,
    )
    .join('');
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr>${box(x, y, width, height)}<a:noFill/></p:spPr>
    <p:txBody><a:bodyPr anchor="t" lIns="0" tIns="0" rIns="0" bIns="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
}

function common(shapes: string) {
  return `<p:cSld><p:bg><p:bgPr>${fill('FFFFFF')}<a:effectLst/></p:bgPr></p:bg><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name="Group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
    ${shapes}</p:spTree></p:cSld>`;
}

function titleSlide(board: Board) {
  const n = board.phases.length;
  return (
    textBox(2, 'Brand', 'Talcmap', 64, 58, 440, 48, 20, ACCENT, true) +
    textBox(3, 'Title', board.title, 64, 245, 1152, 166, 48, INK, true) +
    textBox(4, 'Subtitle', board.sub, 64, 433, 1152, 112, 22, GREY) +
    textBox(5, 'Phase count', `${n} phase${n === 1 ? '' : 's'}`, 64, 625, 220, 40, 16, GREY) +
    textBox(6, 'Marking', board.marking?.text ?? '', 880, 625, 336, 40, 16, ACCENT, true)
  );
}

function phaseSlide(board: Board, index: number) {
  const phase = board.phases[index]!;
  const noteSize = phase.note.length > 400 ? 12 : phase.note.length > 240 ? 14 : 16;
  const titleSize = phase.name.length > 44 ? 17 : phase.name.length > 25 ? 20 : 24;
  return (
    textBox(2, 'Phase number', `PHASE ${index}`, 32, 40, 266, 28, 12, ACCENT, true) +
    textBox(3, 'Phase name', phase.name, 32, 88, 266, 108, titleSize, INK, true) +
    textBox(4, 'Caption', phase.note, 32, 208, 266, 366, noteSize, GREY) +
    textBox(5, 'Board title', board.title, 32, 625, 266, 62, 12, GREY, true) +
    `<p:pic><p:nvPicPr><p:cNvPr id="6" name="Map"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
    <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
    <p:spPr>${box(W - 24 - MAP_W, 24, MAP_W, MAP_H)}</p:spPr></p:pic>`
  );
}

function theme() {
  const palette = {
    dk1: INK,
    lt1: 'FFFFFF',
    dk2: GREY,
    lt2: 'F0F2F4',
    accent1: ACCENT,
    accent2: '057E7B',
    accent3: 'B94E33',
    accent4: '7C9597',
    accent5: 'DFB16D',
    accent6: '5C7284',
    hlink: ACCENT,
    folHlink: GREY,
  };
  const scheme = Object.entries(palette)
    .map(([key, colour]) => `<a:${key}><a:srgbClr val="${colour}"/></a:${key}>`)
    .join('');
  const face = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>';
  const style = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return `<a:theme ${NAMESPACES} name="Talcmap"><a:themeElements>
    <a:clrScheme name="Talcmap">${scheme}</a:clrScheme>
    <a:fontScheme name="Talcmap"><a:majorFont>${face}</a:majorFont><a:minorFont>${face}</a:minorFont></a:fontScheme>
    <a:fmtScheme name="Talcmap"><a:fillStyleLst>${style.repeat(3)}</a:fillStyleLst>
    <a:lnStyleLst>${[9525, 19050, 28575].map((width) => `<a:ln w="${width}">${style}</a:ln>`).join('')}</a:lnStyleLst>
    <a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst>
    <a:bgFillStyleLst>${style.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

/** Package one map JPEG per phase into a PowerPoint file. */
export function slideDeck(board: Board, maps: Uint8Array[]): Blob {
  if (maps.length !== board.phases.length) throw new Error('A phase has no map.');
  const parts: Record<string, Uint8Array> = {};
  const overrides: string[] = [];
  function xml(name: string, source: string, type?: string) {
    parts[name] = strToU8(XML + source);
    if (type) overrides.push(`<Override PartName="/${name}" ContentType="${type}"/>`);
  }
  function relationships(file: string, targets: [string, string][]) {
    const at = file.lastIndexOf('/') + 1;
    xml(
      file.slice(0, at) + '_rels/' + file.slice(at) + '.rels',
      `<Relationships xmlns="${PKG}/relationships">` +
        targets
          .map(
            ([kind, target], i) =>
              `<Relationship Id="rId${i + 1}" Type="${OFFICE}/${kind}" Target="${target}"/>`,
          )
          .join('') +
        '</Relationships>',
    );
  }

  relationships('', [['officeDocument', 'ppt/presentation.xml']]);
  xml('ppt/theme/theme1.xml', theme(), 'application/vnd.openxmlformats-officedocument.theme+xml');
  xml(
    'ppt/slideMasters/slideMaster1.xml',
    `<p:sldMaster ${NAMESPACES}>${common('')}
    <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
    <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    PRESENT + 'slideMaster+xml',
  );
  relationships('ppt/slideMasters/slideMaster1.xml', [
    ['slideLayout', '../slideLayouts/slideLayout1.xml'],
    ['theme', '../theme/theme1.xml'],
  ]);
  xml(
    'ppt/slideLayouts/slideLayout1.xml',
    `<p:sldLayout ${NAMESPACES} type="blank" preserve="1">${common('')}</p:sldLayout>`,
    PRESENT + 'slideLayout+xml',
  );
  relationships('ppt/slideLayouts/slideLayout1.xml', [
    ['slideMaster', '../slideMasters/slideMaster1.xml'],
  ]);

  const slideRels: [string, string][] = [['slideMaster', 'slideMasters/slideMaster1.xml']];
  const slideIds: string[] = [];
  for (let i = 0; i <= maps.length; i++) {
    const file = `slides/slide${i + 1}.xml`;
    const targets: [string, string][] = [['slideLayout', '../slideLayouts/slideLayout1.xml']];
    if (i) {
      const image = `media/map${i}.jpg`;
      parts['ppt/' + image] = maps[i - 1]!;
      targets.push(['image', '../' + image]);
    }
    const shapes = i === 0 ? titleSlide(board) : phaseSlide(board, i - 1);
    xml('ppt/' + file, `<p:sld ${NAMESPACES}>${common(shapes)}</p:sld>`, PRESENT + 'slide+xml');
    relationships('ppt/' + file, targets);
    slideRels.push(['slide', file]);
    slideIds.push(`<p:sldId id="${256 + i}" r:id="rId${slideRels.length}"/>`);
  }
  relationships('ppt/presentation.xml', slideRels);
  xml(
    'ppt/presentation.xml',
    `<p:presentation ${NAMESPACES}>
    <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
    <p:sldIdLst>${slideIds.join('')}</p:sldIdLst><p:sldSz cx="${emu(W)}" cy="${emu(H)}"/>
    <p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    PRESENT + 'presentation.main+xml',
  );
  xml(
    '[Content_Types].xml',
    `<Types xmlns="${PKG}/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>
    ${overrides.join('')}</Types>`,
  );
  return new Blob([new Uint8Array(zipSync(parts, { level: 0 }))], {
    type: PRESENT + 'presentation',
  });
}

/** Render phase maps one at a time, retaining only their encoded bytes. */
export async function presentation(ctx: ExportContext): Promise<Blob> {
  const draw = await renderer(ctx, fitted(ctx, MAP_W, MAP_H), 2);
  const g = surface(MAP_W * 2, MAP_H * 2);
  const maps: Uint8Array[] = [];
  for (const phase of ctx.board.phases) {
    g.drawImage(await draw(phase.id), 0, 0, g.canvas.width, g.canvas.height);
    const blob = await canvasBlob(g.canvas, 'image/jpeg', 0.94);
    if (blob.type !== 'image/jpeg') throw new Error('JPEG encoding is unavailable.');
    maps.push(new Uint8Array(await blob.arrayBuffer()));
  }
  return slideDeck(ctx.board, maps);
}
