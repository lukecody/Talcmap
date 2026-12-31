// Builds the symbol name table that @talcmap/core loads on demand.
// Run with: node scripts/build-symbol-table.mjs   (then commit the two files it writes)
//
// It merges three MIT-licensed name tables into one compact structure:
//   stanag-app6    APP-6D names (British spellings); the preferred name of every row
//   mil-std-2525   MIL-STD-2525D names; kept as the US alias where they differ
//   milstandard-e  MIL-STD-2525E names; adds what only E has, and E's own name where it differs
// and asks milsymbol (MIT) which of the rows it can draw. The letter-code conversion table is
// made by running every APP-6B / 2525C function id through @orbat-mapper/convert-symbology (MIT).
// All five are development dependencies of @talcmap/core: nothing here is needed at run time.

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../packages/core/package.json', import.meta.url));
const { ms2525e } = require('milstandard-e');
const { ms2525b, ms2525c, ms2525d } = require('mil-std-2525');
const { app6b, app6d } = require('stanag-app6');
const ms = require('milsymbol');
const convert = await import('@orbat-mapper/convert-symbology');

// Flags on a row. Keep in step with packages/core/src/symbols/table.ts.
const IN_APP6D = 1;
const IN_2525D = 2;
const IN_2525E = 4;
const DRAWN_APP6 = 8;
const DRAWN_2525 = 16;
const GROUP_ONLY = 32;
const DRAWN_E = 64;

const SET_ORDER = [
  '10', '15', '20', '11', '27', '01', '02', '05', '06', '30', '35', '36', '40', '25', '50',
  '51', '52', '53', '54', '60',
]; // prettier-ignore

const clean = (text) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/[–—]/g, '-')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
const reserved = (text) => /reserved|^\{.*\}$|^version extension flag$/i.test(text);
const same = (a, b) =>
  a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The name a row has at its own level, and the names of the levels above it. */
function levels(row) {
  const names = [row['Entity'], row['Entity Type'], row['Entity Subtype']].map(clean);
  return names;
}

function ownLevel(code) {
  if (code.slice(2) === '0000') return 0;
  if (code.slice(4) === '00') return 1;
  return 2;
}

function valid(sidc, standard) {
  return new ms.Symbol(sidc, { standard }).isValid() === true;
}

function svg(sidc, standard) {
  return new ms.Symbol(sidc, { standard, size: 30 }).asSVG();
}

function entityRows(set) {
  const sources = [
    [app6d[set]?.mainIcon ?? [], IN_APP6D],
    [ms2525d[set]?.mainIcon ?? [], IN_2525D],
    [ms2525e[set]?.mainIcon ?? [], IN_2525E],
  ];
  /** code -> { names: [app6, d, e], flags } */
  const rows = new Map();
  const groups = new Map();
  sources.forEach(([list, bit], index) => {
    for (const raw of list) {
      const code = clean(raw.Code);
      if (!/^\d{6}$/.test(code)) continue;
      const names = levels(raw);
      const level = ownLevel(code);
      // A row may leave the deeper names empty: its own name is the deepest one given.
      let name = names[level];
      if (!name)
        name =
          names
            .slice(0, level + 1)
            .reverse()
            .find(Boolean) ?? '';
      if (!name || reserved(name)) continue;
      const row = rows.get(code) ?? { names: ['', '', ''], flags: 0 };
      row.names[index] ||= name;
      row.flags |= bit;
      rows.set(code, row);
      // Remember the names of the levels above, in case the table has no row for them.
      if (level >= 1 && names[0]) noteGroup(groups, code.slice(0, 2) + '0000', names[0], index);
      if (level === 2 && names[1]) noteGroup(groups, code.slice(0, 4) + '00', names[1], index);
    }
  });
  for (const [code, names] of groups) {
    if (rows.has(code)) continue;
    rows.set(code, { names, flags: GROUP_ONLY });
  }
  const out = [];
  for (const code of [...rows.keys()].sort()) {
    const row = rows.get(code);
    const [a, d, e] = row.names;
    const name = a || d || e;
    const us = d || e;
    const alias = us && !same(us, name) ? us : '';
    const eName = e && !same(e, name) && !same(e, alias || name) ? e : '';
    let flags = row.flags;
    const sidc = `1003${set}0000${code}0000`;
    if (valid(sidc, 'APP6')) flags |= DRAWN_APP6;
    if (valid(sidc, '2525')) flags |= DRAWN_2525;
    if (valid(`1303${set}0000${code}0000`, '2525')) flags |= DRAWN_E;
    const tuple = [code, name, alias, flags];
    if (eName) tuple.push(eName);
    out.push(tuple);
  }
  return out;
}

function noteGroup(groups, code, name, index) {
  if (reserved(name)) return;
  const names = groups.get(code) ?? ['', '', ''];
  names[index] ||= name;
  groups.set(code, names);
}

function modifierRows(set, sector, probe) {
  const key = sector === 1 ? 'modifier1' : 'modifier2';
  const field = sector === 1 ? 'First Modifier' : 'Second Modifier';
  const sources = [
    [app6d[set]?.[key] ?? [], IN_APP6D],
    [ms2525d[set]?.[key] ?? [], IN_2525D],
    [ms2525e[set]?.[key] ?? [], IN_2525E],
  ];
  const rows = new Map();
  sources.forEach(([list, bit], index) => {
    for (const raw of list) {
      const code = clean(raw.Code);
      const name = clean(raw[field]);
      if (!/^\d{2}$/.test(code) || code === '00' || !name || reserved(name)) continue;
      const row = rows.get(code) ?? { names: ['', '', ''], flags: 0 };
      row.names[index] ||= name;
      row.flags |= bit;
      rows.set(code, row);
    }
  });
  const out = [];
  for (const code of [...rows.keys()].sort()) {
    const row = rows.get(code);
    const [a, d, e] = row.names;
    const name = a || d || e;
    const us = d || e;
    const alias = us && !same(us, name) ? us : '';
    const eName = e && !same(e, name) && !same(e, alias || name) ? e : '';
    let flags = row.flags;
    if (probe) {
      const tail = sector === 1 ? `${code}00` : `00${code}`;
      for (const [standard, bit, version] of [
        ['APP6', DRAWN_APP6, '10'],
        ['2525', DRAWN_2525, '10'],
        ['2525', DRAWN_E, '13'],
      ]) {
        const base = `${version}03${set}0000${probe}`;
        if (svg(`${base}${tail}`, standard) !== svg(`${base}0000`, standard)) flags |= bit;
      }
    }
    const tuple = [code, name, alias, flags];
    if (eName) tuple.push(eName);
    out.push(tuple);
  }
  return out;
}

function commonModifiers(sector) {
  const key = sector === 1 ? 'modifier1' : 'modifier2';
  const field = sector === 1 ? 'First Modifier' : 'Second Modifier';
  const out = [];
  for (const raw of ms2525e.common?.[key] ?? []) {
    const code = clean(raw.Code);
    const name = clean(raw[field]);
    if (!/^\d{3}$/.test(code) || !name || reserved(name)) continue;
    out.push([code, name, clean(raw.Category)]);
  }
  return out.sort((x, y) => x[0].localeCompare(y[0]));
}

const sets = [];
for (const code of SET_ORDER) {
  const names = [app6d[code]?.name, ms2525d[code]?.name, ms2525e[code]?.name].map(clean);
  const entities = entityRows(code);
  // A plain symbol of this set that milsymbol draws, to try the modifiers on.
  const probe =
    entities.find(
      (row) => row[3] & DRAWN_APP6 && row[3] & DRAWN_2525 && row[0] !== '000000',
    )?.[0] ?? entities.find((row) => row[3] & (DRAWN_APP6 | DRAWN_2525))?.[0];
  sets.push({
    c: code,
    n: names[0] || names[1] || names[2],
    e: entities,
    m1: modifierRows(code, 1, probe),
    m2: modifierRows(code, 2, probe),
  });
}

const table = {
  v: 1,
  sources: {
    'stanag-app6': require('stanag-app6/package.json').version,
    'mil-std-2525': require('mil-std-2525/package.json').version,
    'milstandard-e': require('milstandard-e/package.json').version,
    milsymbol: require('milsymbol/package.json').version,
  },
  sets,
  common: { m1: commonModifiers(1), m2: commonModifiers(2) },
};

// ---------- letter codes ----------

/** Every letter-based function id the two older editions list, as `scheme + dimension + id`. */
function letterIds() {
  const ids = new Map();
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node.codingscheme === 'string' && typeof node.functionid === 'string') {
      const scheme = node.codingscheme.trim();
      const dimension = (node.battledimension ?? node.category ?? '').trim();
      const id = node.functionid.trim().padEnd(6, '-').slice(0, 6);
      if (scheme.length === 1 && dimension.length === 1 && /^[A-Z-]{6}$/.test(id)) {
        ids.set(scheme + dimension + id, clean(node.name));
      }
      return;
    }
    Object.values(node).forEach(walk);
  };
  walk(app6b);
  walk(ms2525c);
  walk(ms2525b);
  return ids;
}

const entityMap = {};
let converted = 0;
let unconverted = 0;
for (const key of [...letterIds().keys()].sort()) {
  const [scheme, dimension] = key;
  const id = key.slice(2);
  const letter = `${scheme}F${dimension}P${id}-----`;
  const result = convert.convertLetterSidc2NumberSidc(letter);
  if (!result.success || !/^\d{20}$/.test(result.sidc)) {
    unconverted++;
    continue;
  }
  // symbol set + entity + both modifiers
  entityMap[key] = result.sidc.slice(4, 6) + result.sidc.slice(10, 20);
  converted++;
}

/** Positional parts, found by asking the converter about a plain infantry unit. */
function probeLetters() {
  const identity = {};
  for (const letter of 'PUAFNSHGWMDLJK') {
    const r = convert.convertLetterSidc2NumberSidc(`S${letter}GPUCI---*****`);
    if (r.success) identity[letter] = r.sidc.slice(2, 4);
  }
  const status = {};
  for (const letter of 'APCDXF') {
    const r = convert.convertLetterSidc2NumberSidc(`SFG${letter}UCI---*****`);
    if (r.success) status[letter] = r.sidc[6];
  }
  const amplifier = {};
  const firsts = '-ABCDEFGHMN';
  const seconds = '-ABCDEFGHIJKLMNOPQRSTUVWXY';
  for (const a of firsts) {
    for (const b of seconds) {
      if (a === '-' && b === '-') continue;
      // Mobility belongs on equipment; everything else is tried on a unit.
      const body = a === 'M' || a === 'N' ? 'SFGPEVAT--' : 'SFGPUCI---';
      const r = convert.convertLetterSidc2NumberSidc(`${body}${a}${b}***`);
      if (!r.success) continue;
      const digits = r.sidc.slice(7, 10);
      if (digits === '000') continue;
      // Keep only pairs the standard defines: a made-up second letter converts to nothing new.
      const alone = convert.convertLetterSidc2NumberSidc(`${body}${a}-***`);
      if (b !== '-' && alone.success && alone.sidc.slice(7, 10) === digits) continue;
      amplifier[a + b] = digits;
    }
  }
  return { identity, status, amplifier };
}

const letters = { v: 1, entities: entityMap, ...probeLetters() };

const header = (what) =>
  `// GENERATED by scripts/build-symbol-table.mjs. Do not edit: change the script and run it again.\n` +
  `// ${what}\n\n`;
const asModule = (name, doc, value) =>
  `/** ${doc} */\nexport const ${name}: string =\n  ${JSON.stringify(JSON.stringify(value))};\n`;

const dir = new URL('../packages/core/src/symbols/data/', import.meta.url);
writeFileSync(
  new URL('table-data.ts', dir),
  header(
    'Names of every symbol set, entity and modifier in APP-6D, MIL-STD-2525D and MIL-STD-2525E.',
  ) +
    asModule(
      'SYMBOL_TABLE_JSON',
      'The symbol table as JSON text. Read it with `loadSymbolTable`.',
      table,
    ),
);
writeFileSync(
  new URL('letter-data.ts', dir),
  header('How 15-character letter codes (APP-6B, MIL-STD-2525C) map to number codes.') +
    asModule('LETTER_TABLE_JSON', 'The letter-code conversion table as JSON text.', letters),
);

const count = (pick) => sets.reduce((sum, set) => sum + pick(set), 0);
console.log(`sets ${sets.length}`);
for (const set of sets) {
  const drawn = set.e.filter((row) => row[3] & (DRAWN_APP6 | DRAWN_2525)).length;
  console.log(
    `  ${set.c} ${set.n}: ${set.e.length} entities (${drawn} drawn), ${set.m1.length} + ${set.m2.length} modifiers`,
  );
}
console.log(
  `entities ${count((s) => s.e.length)}, modifiers ${count((s) => s.m1.length + s.m2.length)}`,
);
console.log(`common modifiers ${table.common.m1.length} + ${table.common.m2.length}`);
console.log(`letter ids converted ${converted}, not converted ${unconverted}`);
console.log(`identity ${JSON.stringify(letters.identity)}`);
console.log(`status ${JSON.stringify(letters.status)}`);
console.log(`amplifier ${JSON.stringify(letters.amplifier)}`);
