// The full symbol set: the generated table, explanations for every part of a code, search, the
// description resolver, editing, letter codes and backwards compatibility.

import * as convert from '@orbat-mapper/convert-symbology';
import ms from 'milsymbol';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Affiliation, Arm, Echelon, SymbolTable, UnitDescriptor } from '../src/index.js';
import {
  AMPLIFIERS,
  ARMS,
  BLANK_SIDC,
  CONTEXTS,
  HQ_VALUES,
  IDENTITIES,
  ROW_FLAGS,
  SIDC_LAYOUT,
  STATUSES,
  SYMBOL_SETS,
  allSimpleUnits,
  commonSymbols,
  descriptorToSidc,
  explainDescriptor,
  explainSidc,
  explainUnit,
  hitSidc,
  isDrawn,
  isUnit,
  joinSidc,
  letterSidc,
  letterToNumberSidc,
  loadSymbolTable,
  makeSidc,
  numberToLetterSidc,
  parseUnitDescription,
  renderSymbol,
  resolveUnitDescription,
  searchSymbols,
  seedBoard,
  setSidcAffiliation,
  setSidcFlags,
  setSidcPart,
  setSidcSymbol,
  sidcAffiliation,
  sidcFlags,
  sidcOptions,
  sizeName,
  splitSidc,
  symbolTable,
  toNumberSidc,
  unitTitle,
  validateSidc,
} from '../src/index.js';

const require = createRequire(import.meta.url);
interface SourceRow {
  Code: string;
  Entity?: string;
  'Entity Type'?: string;
  'Entity Subtype'?: string;
  'First Modifier'?: string;
}
type SourceSets = Record<string, { name: string; mainIcon: SourceRow[]; modifier1: SourceRow[] }>;
const { app6d } = require('stanag-app6') as { app6d: SourceSets };
const { ms2525d } = require('mil-std-2525') as { ms2525d: SourceSets };

let table: SymbolTable;
beforeAll(async () => {
  table = await loadSymbolTable();
});

const clean = (text: string | undefined): string =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/[–—]/g, '-')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();

describe('the generated symbol table', () => {
  it('is null until loaded and the same object afterwards', async () => {
    expect(symbolTable()).toBe(table);
    expect(await loadSymbolTable()).toBe(table);
  });

  it('has every symbol set with the expected number of rows', () => {
    const counts = Object.fromEntries(
      table.sets.map((s) => [
        s.code,
        [s.entities.length, s.modifiers1.length, s.modifiers2.length],
      ]),
    );
    expect(counts).toEqual({
      '10': [220, 99, 85],
      '15': [230, 23, 9],
      '20': [132, 16, 10],
      '11': [12, 26, 2],
      '27': [52, 55, 39],
      '01': [53, 39, 12],
      '02': [2, 9, 16],
      '05': [37, 7, 12],
      '06': [2, 4, 15],
      '30': [94, 25, 16],
      '35': [23, 22, 17],
      '36': [66, 0, 0],
      '40': [153, 20, 0],
      '25': [665, 51, 5],
      '50': [5, 65, 1],
      '51': [5, 65, 1],
      '52': [5, 65, 1],
      '53': [5, 65, 1],
      '54': [5, 65, 1],
      '60': [72, 13, 7],
    });
    // Every symbol set in the table has a hand-written positional entry, and the other way round.
    expect(table.sets.map((s) => s.code).sort()).toEqual(SYMBOL_SETS.map((s) => s.code).sort());
  });

  it('has no duplicate codes and well-formed rows', () => {
    for (const set of table.sets) {
      for (const list of [set.entities, set.modifiers1, set.modifiers2]) {
        const codes = list.map((row) => row.code);
        expect(new Set(codes).size, `set ${set.code}`).toBe(codes.length);
      }
      for (const row of set.entities) {
        expect(row.code).toMatch(/^\d{6}$/);
        expect(row.name.length).toBeGreaterThan(0);
        expect(row.name).not.toMatch(/reserved/i);
        expect(row.path[row.path.length - 1]).toBe(row.name);
        expect(row.path.length).toBeLessThanOrEqual(row.level + 1);
      }
      for (const row of [...set.modifiers1, ...set.modifiers2]) {
        expect(row.code).toMatch(/^\d{2}$/);
        expect(row.code).not.toBe('00');
      }
    }
  });

  it('carries the APP-6D name of every APP-6D row, and the 2525D name as the alias', () => {
    let checked = 0;
    for (const [set, source] of Object.entries(app6d)) {
      for (const raw of source.mainIcon) {
        const code = clean(raw.Code);
        const names = [raw.Entity, raw['Entity Type'], raw['Entity Subtype']].map(clean);
        const level = code.slice(2) === '0000' ? 0 : code.slice(4) === '00' ? 1 : 2;
        const own =
          names[level] ||
          names
            .slice(0, level + 1)
            .reverse()
            .find(Boolean) ||
          '';
        if (!/^\d{6}$/.test(code) || !own || /reserved/i.test(own) || /^\{.*\}$/.test(own))
          continue;
        const row = table.entity(set, code);
        expect(row, `${set}:${code}`).toBeDefined();
        expect(row!.name, `${set}:${code}`).toBe(own);
        expect(row!.flags & ROW_FLAGS.app6d).toBeTruthy();
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1500);
    // Spot checks against both sources, by hand.
    expect(table.entity('10', '121100')!.name).toBe('Infantry');
    expect(table.entity('10', '120500')!.name).toBe(
      'Armour/Armoured/Mechanized/Self-Propelled/Tracked',
    );
    expect(table.entity('10', '120500')!.us).toBe(
      'Armor/Armored/Mechanized/Self-Propelled/Tracked',
    );
    expect(table.entity('10', '130800')!.path).toEqual(['Fires', 'Mortar']);
    expect(table.entity('15', '120200')!.name).toBe('Tank');
    expect(table.entity('25', '130300')!.name).toBe('Checkpoint');
    expect(table.entity('30', '120204')!.path).toEqual([
      'Military Combatant',
      'Surface Combatant, Line',
      'Frigate',
    ]);
    expect(table.entity('01', '110200')!.name).toBe('Rotary Wing');
    expect(table.modifier('10', 1, '44')!.name).toBe('NATO Medical Role 3');
    expect(table.modifier('10', 2, '01')!.name).toBe('Airborne');
    // The two standards give some modifier codes different meanings: both are kept.
    const m = table.modifier('10', 1, '01')!;
    expect(m.name).toBe('Air Mobile/Air Assault');
    expect(m.us).toBe(
      clean(ms2525d['10']!.modifier1.find((r) => r.Code === '01')!['First Modifier']),
    );
    expect(m.us).toBe('Tactical Satellite Communications');
    expect(table.commonModifier(1, '107')!.name).toBe('Armored');
  });

  it('draws every entity it says can be drawn, for all four sides, in both standards', () => {
    // Exhaustive: every row of every set, friend, hostile, neutral and unknown, APP-6 and 2525.
    let drawn = 0;
    for (const set of table.sets) {
      for (const row of set.entities) {
        for (const standard of ['APP6', '2525'] as const) {
          const claims = isDrawn(row, standard);
          for (const identity of ['3', '6', '4', '1']) {
            const sidc = makeSidc({ identity, symbolSet: set.code, entity: row.code });
            const valid = renderSymbol(sidc, { standard }).valid;
            if (valid !== claims)
              throw new Error(`${sidc} ${standard}: table ${claims}, milsymbol ${valid}`);
            if (valid) drawn++;
          }
        }
      }
    }
    expect(drawn).toBeGreaterThan(10000);
  }, 60_000);
});

describe('the positional tables agree with milsymbol', () => {
  const meta = (sidc: string): Record<string, unknown> => ({
    ...new ms.Symbol(sidc).getMetadata(),
  });

  it('standard identities', () => {
    const shown: Record<Affiliation, string> = {
      F: 'Friend',
      H: 'Hostile',
      N: 'Neutral',
      U: 'Unknown',
    };
    for (const identity of IDENTITIES) {
      const m = meta(makeSidc({ identity: identity.code, entity: '121100' }));
      expect(m['affiliation'], identity.name).toBe(shown[identity.affiliation]);
      expect(Boolean(m['notpresent']), identity.name).toBe(identity.dashed);
    }
    // Joker and faker: friendly shapes on exercise.
    expect(meta(makeSidc({ context: '1', identity: '5', entity: '121100' }))['joker']).toBe(true);
    expect(meta(makeSidc({ context: '1', identity: '6', entity: '121100' }))['faker']).toBe(true);
  });

  it('contexts, statuses and the headquarters digit', () => {
    for (const context of CONTEXTS) {
      expect(meta(makeSidc({ context: context.code }))['context']).toBe(context.name);
    }
    const conditions = ['', '', 'FullyCapable', 'Damaged', 'Destroyed', 'FullToCapacity'];
    for (const status of STATUSES) {
      const m = meta(makeSidc({ status: status.code, entity: '121100' }));
      expect(m['condition'] ?? '', status.name).toBe(conditions[Number(status.code)]);
      expect(Boolean(m['notpresent'])).toBe(status.code === '1');
    }
    for (const value of HQ_VALUES) {
      const sidc = makeSidc({ hq: value.code, entity: '121100' });
      const m = meta(sidc);
      const flags = sidcFlags(sidc);
      expect(Boolean(m['headquarters']), value.name).toBe(flags.hq);
      expect(Boolean(m['taskForce']), value.name).toBe(flags.taskForce);
      expect(Boolean(m['feintDummy']), value.name).toBe(flags.dummy);
      expect(/headquarters/i.test(value.name)).toBe(flags.hq);
      expect(/task force/i.test(value.name)).toBe(flags.taskForce);
      expect(/dummy/i.test(value.name)).toBe(flags.dummy);
    }
  });

  it('echelons, mobility, towed arrays and leadership', () => {
    for (const amplifier of AMPLIFIERS) {
      const set = { echelon: '10', mobility: '15', array: '30', leadership: '27' }[amplifier.kind];
      const m = meta(makeSidc({ symbolSet: set, amplifier: amplifier.code, entity: '110000' }));
      const key = amplifier.kind === 'array' ? 'mobility' : amplifier.kind;
      const value = m[key];
      const theirs = typeof value === 'string' ? value.toLowerCase() : '';
      expect(theirs, amplifier.code).toBe((amplifier.us ?? amplifier.name).toLowerCase());
    }
  });

  it('symbol sets and their frames', () => {
    const dimension = {
      air: 'Air',
      space: 'Air',
      'land-unit': 'Ground',
      'land-installation': 'Ground',
      activity: 'Ground',
      'land-equipment': 'Sea',
      'sea-surface': 'Sea',
      subsurface: 'Subsurface',
      dismounted: 'LandDismountedIndividual',
      none: '',
    };
    for (const set of SYMBOL_SETS) {
      const m = meta(makeSidc({ symbolSet: set.code, entity: '110000' }));
      expect(m['dimension'], set.name).toBe(dimension[set.domain]);
      expect(Boolean(m['space']), set.name).toBe(set.domain === 'space');
      expect(Boolean(m['installation']), set.name).toBe(set.domain === 'land-installation');
      expect(Boolean(m['activity']), set.name).toBe(set.domain === 'activity');
    }
  });
});

describe('the glossary', () => {
  it('names real codes: each entry’s check word is in the table’s name for its code', () => {
    for (const entry of table.glossaryEntries) {
      const row = table.entity(entry.set, entry.entity);
      expect(row, `${entry.set}:${entry.entity} ${entry.title}`).toBeDefined();
      expect(row!.name.toLowerCase(), `${entry.set}:${entry.entity} ${entry.title}`).toContain(
        entry.check.toLowerCase(),
      );
      expect(isDrawn(row!), `${entry.title} is drawn`).toBe(true);
      if (entry.m1) expect(table.modifier(entry.set, 1, entry.m1), entry.title).toBeDefined();
      if (entry.m2) expect(table.modifier(entry.set, 2, entry.m2), entry.title).toBeDefined();
      expect(entry.does).toMatch(/[.)]$/);
      expect(entry.title).toBe(entry.title.trim());
    }
    for (const set of table.sets) {
      for (const sector of [1, 2] as const) {
        for (const row of sector === 1 ? set.modifiers1 : set.modifiers2) {
          const gloss = table.modifierGlossary(set.code, sector, row.code);
          if (gloss) expect(row.name.toLowerCase()).toContain(gloss.check.toLowerCase());
        }
      }
    }
  });

  it('covers at least 150 entities, the nine arms word for word, and the common ones', () => {
    const plain = table.glossaryEntries.filter((e) => !e.m1 && !e.m2);
    expect(plain.length).toBeGreaterThanOrEqual(150);
    expect(new Set(plain.map((e) => `${e.set}:${e.entity}`)).size).toBe(plain.length);
    for (const arm of Object.values(ARMS)) {
      const entry = table.glossary('10', arm.entity)!;
      expect(entry.title).toBe(arm.adj);
      expect(entry.does).toBe(arm.does);
      expect(entry.icon).toBe(arm.icon);
    }
    const top = [
      ['10', '130800'], ['10', '130100'], ['10', '111000'], ['10', '141200'], ['10', '161100'],
      ['10', '121700'], ['10', '121500'], ['10', '120600'], ['15', '120200'], ['15', '120103'],
      ['15', '110900'], ['15', '130100'], ['01', '110200'], ['01', '110300'], ['20', '120702'],
      ['30', '120204'], ['35', '110100'], ['25', '130300'], ['25', '131400'], ['40', '110300'],
    ] as const; // prettier-ignore
    for (const [set, code] of top)
      expect(table.glossary(set, code), `${set}:${code}`).toBeDefined();
    expect(commonSymbols(table, '10').length).toBeGreaterThan(60);
  });
});

describe('explainSidc', () => {
  it('explains every part of a broad sample of codes', () => {
    // Every fifth drawable entity of every set, cycling through identities, statuses, contexts,
    // headquarters digits and each set's own amplifiers, with a modifier where the set has any.
    let n = 0;
    for (const set of table.sets) {
      const amps = sidcOptions(makeSidc({ symbolSet: set.code }), 'amplifier').map((o) => o.code);
      const drawn = set.entities.filter((row) => isDrawn(row));
      for (let i = 0; i < drawn.length; i += 5) {
        const row = drawn[i]!;
        const sidc = makeSidc({
          context: String(n % 3),
          identity: String(n % 7),
          symbolSet: set.code,
          status: String(n % 6),
          hq: set.code === '10' ? String(n % 8) : '0',
          amplifier: amps[n % amps.length]!,
          entity: row.code,
          modifier1: set.modifiers1[n % (set.modifiers1.length || 1)]?.code ?? '00',
          modifier2:
            n % 2 ? (set.modifiers2[n % (set.modifiers2.length || 1)]?.code ?? '00') : '00',
        });
        const x = explainSidc(sidc);
        expect(x.format).toBe('number');
        expect(x.parts.map((p) => p.id)).toEqual(SIDC_LAYOUT.map((p) => p.id));
        expect(x.parts.map((p) => p.code).join('')).toBe(sidc);
        for (const part of x.parts) {
          expect(part.known, `${sidc} ${part.id}`).toBe(true);
          for (const text of [part.label, part.plain, part.name, part.meaning, part.shows]) {
            expect(text.length, `${sidc} ${part.id}`).toBeGreaterThan(2);
            expect(text).not.toMatch(/undefined|null|\[object/);
          }
          expect(sidc.slice(part.start, part.start + part.length)).toBe(part.code);
        }
        expect(x.title).not.toMatch(/undefined| {2}/);
        expect(x.issues.filter((issue) => issue.level === 'error')).toEqual([]);
        n++;
      }
    }
    expect(n).toBeGreaterThan(250);
  });

  it('writes titles in plain English', () => {
    expect(explainSidc('10061000131308000000').title).toBe('Enemy mortar section');
    expect(explainSidc('10041000001614004400').title).toBe('Neutral field hospital');
    expect(explainSidc('10060100001102000100').title).toBe('Enemy attack helicopter');
    expect(explainSidc('10061010151205010000').title).toBe(
      'Enemy planned armoured reconnaissance squadron',
    );
    expect(explainSidc('10031000151110000000').title).toBe('Friendly signals squadron');
    expect(explainSidc('10031004161210000000').title).toBe(
      'Friendly combined arms regiment task force',
    );
    expect(explainSidc('10061002210000000000').title).toBe('Enemy division headquarters');
    expect(explainSidc('10031500331202000000').title).toBe('Friendly tank (vehicle)');
    expect(explainSidc('10161000001211000000').title).toBe('Faker infantry unit');
    expect(explainSidc('10031500001102010000').title).toBe('Friendly machine gun, light');
    expect(explainSidc('10031030161205000000').title).toBe('Friendly tank regiment (damaged)');
    // MIL-STD-2525 names where they differ.
    expect(explainSidc('10061000141205000000', { standard: '2525' }).title).toBe(
      'Enemy tank platoon',
    );
    expect(sizeName('120500', '14')).toBe('troop');
    expect(sizeName('130300', '15')).toBe('battery');
    expect(sizeName('121100', '16')).toBe('battalion');
    expect(sizeName('120600', '15')).toBe('squadron');
    expect(sizeName('121100', '21')).toBe('division');
  });

  it('says what each part means and how it shows', () => {
    const x = explainSidc('10061000131308000000');
    const by = Object.fromEntries(x.parts.map((p) => [p.id, p]));
    expect(by['identity']!.name).toBe('Hostile');
    expect(by['identity']!.shows).toContain('Diamond, red');
    expect(by['symbolSet']!.name).toBe('Land unit');
    expect(by['amplifier']!.shows).toBe('Two dots above the frame.');
    expect(by['entity']!.name).toBe('Fires - Mortar');
    expect(by['entity']!.meaning).toContain('lobs bombs over cover');
    expect(x.does).toContain('indirect fire');
    expect(x.letter).toBe('SHGPUCFM---C---');
    const air = explainSidc('10030100001102000100');
    expect(air.parts[2]!.shows).toContain('Rounded arch, open at the bottom, blue');
    expect(air.parts[8]!.name).toBe('Attack/Strike');
    expect(air.parts[8]!.shows).toContain('above the main icon');
    const size = explainSidc('10031000151205000000').parts[6]!;
    expect(size.meaning).toContain('Here that is a squadron.');
    // A modifier whose code means something else in the other standard says so.
    const mod = explainSidc('10031000001211000100').parts[8]!;
    expect(mod.name).toBe('Air Mobile/Air Assault');
    expect(mod.meaning).toContain(
      'MIL-STD-2525 uses this code for “Tactical Satellite Communications”',
    );
    expect(explainSidc('10031000001211000100', { standard: '2525' }).parts[8]!.name).toBe(
      'Tactical Satellite Communications',
    );
  });

  it('explains positional parts without the table, and names what it cannot', () => {
    const x = explainSidc('10061000131308000000', { table: null });
    expect(x.parts).toHaveLength(10);
    expect(x.parts[2]!.name).toBe('Hostile');
    expect(x.parts[7]!.name).toBe('Entity 130800');
    expect(x.letter).toBeNull();
    expect(explainSidc('SFGPUCI----D---', { table: null }).format).toBe('letter');
    expect(explainSidc('SFGPUCI----D---', { table: null }).parts).toEqual([]);
  });

  it('reads letter codes by converting them', () => {
    const x = explainSidc('sfgpuci----d---');
    expect(x.format).toBe('letter');
    expect(x.sidc).toBe('10031000141211000000');
    expect(x.letter).toBe('SFGPUCI----D---');
    expect(x.title).toBe('Friendly infantry platoon');
    expect(explainSidc('SHAPMHA--------').title).toBe('Enemy attack helicopter');
    expect(explainSidc('SHAPMHA').sidc).toBe('10060100001102000100');
  });

  it('reads 30-digit MIL-STD-2525E codes', () => {
    const x = explainSidc('130310000012110000001000000000');
    expect(x.parts).toHaveLength(11);
    expect(x.parts[0]!.name).toBe('MIL-STD-2525E');
    expect(x.parts[10]!.id).toBe('extra');
    // Digit 21 points modifier 1 at the common table: 1 + 07 = 107, Armored.
    const common = explainSidc('130310000012110007001000000000');
    expect(common.parts[8]!.name).toBe('Armored');
  });

  it('reports what is wrong with a code', () => {
    expect(explainSidc('1003').format).toBe('unknown');
    expect(explainSidc('1003').issues[0]!.message).toContain('20 digits');
    expect(explainSidc('hello world').format).toBe('unknown');
    expect(validateSidc('10031000141211000000')).toEqual([]);
    const bad = validateSidc('10091000149999990099');
    expect(bad.map((i) => i.part)).toEqual(['identity', 'entity', 'modifier2']);
    expect(validateSidc('10031500141202000000')[0]!.part).toBe('amplifier');
    expect(validateSidc('10031500141202000000')[0]!.level).toBe('warning');
    expect(validateSidc('10032500001101000000')[0]!.message).toContain('line or an area');
    expect(validateSidc('10039900000000000000')[0]!.part).toBe('symbolSet');
  });
});

describe('searchSymbols', () => {
  const first = (query: string): string => {
    const hit = searchSymbols(table, query)[0];
    return hit ? `${hit.set}:${hit.entity}:${hit.m1}:${hit.m2}` : '';
  };

  it('ranks the obvious thing first', () => {
    expect(first('mortar')).toBe('10:130800:00:00');
    expect(first('recce')).toBe('10:121300:00:00');
    expect(first('field hospital')).toBe('10:161400:44:00');
    expect(first('bridge layer')).toBe('15:130100:00:00');
    expect(first('attack helicopter')).toBe('01:110200:01:00');
    expect(first('tank')).toBe('10:120500:00:00');
    expect(first('Armored recon')).toBe('10:120501:00:00');
    expect(first('anti-tank')).toBe('10:120400:00:00');
    expect(first('drone')).toBe('01:110300:00:00');
    expect(first('checkpoint')).toBe('25:130300:00:00');
    expect(first('frigate')).toBe('30:120204:00:00');
    expect(first('submarine')).toBe('35:110100:00:00');
    expect(first('military police')).toBe('10:141200:00:00');
    expect(first('psyops')).toBe('10:110600:00:00');
    expect(first('zzzz')).toBe('');
    expect(first('')).toBe('');
  });

  it('matches every word, by prefix, in either standard’s spelling', () => {
    const hits = searchSymbols(table, 'mech inf');
    expect(hits[0]!.entity).toBe('121102');
    expect(searchSymbols(table, 'air defense')[0]!.entity).toBe('130100');
    expect(searchSymbols(table, 'mortar', { sets: ['15'] })[0]!.title).toBe('Mortar (weapon)');
    expect(searchSymbols(table, 'tank', { limit: 2 })).toHaveLength(2);
    // Lines and areas cannot be placed as point symbols, so they are never offered.
    expect(searchSymbols(table, 'boundary').every((hit) => hit.set !== '25')).toBe(true);
    // Cyberspace is drawn only with 2525 conventions.
    expect(searchSymbols(table, 'botnet').length).toBe(0);
    expect(searchSymbols(table, 'botnet', { standard: '2525' }).length).toBeGreaterThan(0);
  });

  it('turns a hit into a code, keeping the side', () => {
    const hit = searchSymbols(table, 'field hospital')[0]!;
    expect(hitSidc(hit)).toBe('10031000001614004400');
    expect(hitSidc(hit, '10061012141205000000')).toBe('10061012141614004400');
    // A ship cannot carry a size mark or a headquarters staff.
    expect(hitSidc(searchSymbols(table, 'frigate')[0]!, '10061012141205000000')).toBe(
      '10063010001202040000',
    );
  });
});

describe('resolveUnitDescription', () => {
  it('gives the simple set exactly what parseUnitDescription always has', () => {
    // Every word the old parser knows, in every position, against the old way of making a code.
    const sides = [
      '',
      'enemy',
      'hostile',
      'opfor',
      'friendly',
      'own',
      'blue',
      'neutral',
      'unknown',
      'suspect',
    ];
    const arms = (
      'mech mechanised mechanized ifv warrior bmp anti-tank antitank atgm javelin tank tanks armour armor ' +
      'armoured armored mbt recce recon reconnaissance scout scouts cavalry cav observation artillery arty ' +
      'gun guns howitzer fires engineer engineers sapper sappers eng medic medical ambulance aid casevac ' +
      'logistic logistics supply log fuel ammo ammunition transport infantry inf rifle rifles riflemen foot ' +
      'soldiers'
    ).split(' ');
    const phrases = [
      'armoured infantry',
      'armored infantry',
      'anti tank',
      'anti armour',
      'anti-armour',
    ];
    const sizes = [
      '',
      'section',
      'squad',
      'platoon',
      'troop',
      'tp',
      'company',
      'coy',
      'battery',
      'squadron',
      'sqn',
      'battalion',
      'bn',
      'battlegroup',
      'regiment',
      'brigade',
      'bde',
    ];
    const tails = ['', 'hq', 'headquarters', 'command post', 'planned'];
    let n = 0;
    for (const arm of [...arms, ...phrases]) {
      for (const side of sides) {
        for (const size of sizes) {
          const tail = tails[n % tails.length]!;
          const text = [n % 2 ? tail : '', side, arm, size, n % 2 ? '' : tail]
            .filter(Boolean)
            .join(' ');
          const parsed = parseUnitDescription(text);
          expect(parsed.fn, text).toBeDefined();
          const old: UnitDescriptor = { a: 'F', fn: 'inf', ...parsed };
          const resolved = resolveUnitDescription(text);
          if (resolved.sidc !== descriptorToSidc(old)) {
            throw new Error(
              `"${text}": was ${descriptorToSidc(old)}, now ${resolved.sidc} (${resolved.source})`,
            );
          }
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(9000);
    // The cases in the existing tests, spelt out.
    expect(resolveUnitDescription('enemy tank platoon').sidc).toBe('10061000141205000000');
    expect(resolveUnitDescription('friendly armoured infantry company HQ').sidc).toBe(
      '10031002151211020000',
    );
    expect(resolveUnitDescription('planned hostile sapper squadron').sidc).toBe(
      '10061010151407000000',
    );
    expect(resolveUnitDescription('Neutral medical section.').sidc).toBe('10041000131613000000');
    expect(resolveUnitDescription('our infantry brigade headquarters').sidc).toBe(
      '10031002181211000000',
    );
    expect(resolveUnitDescription('enemy artillery battery').sidc).toBe('10061000151303000000');
    expect(resolveUnitDescription('enemy tank platoon near the bridge').sidc).toBe(
      '10061000141205000000',
    );
  }, 60_000);

  it('finds everything else in the table', () => {
    const got = (text: string): string => {
      const r = resolveUnitDescription(text);
      return `${r.sidc} ${r.source} ${unitTitle(r.sidc)}`;
    };
    expect(got('friendly mortar section')).toBe(
      '10031000131308000000 table Friendly mortar section',
    );
    expect(got('planned enemy armoured recce company')).toBe(
      '10061010151205010000 table Enemy planned armoured reconnaissance squadron',
    );
    expect(got('neutral field hospital')).toBe('10041000001614004400 table Neutral field hospital');
    expect(got('hostile attack helicopter')).toBe(
      '10060100001102000100 table Enemy attack helicopter',
    );
    expect(got('enemy attack helicopter squadron')).toBe(
      '10061000151206000300 table Enemy attack aviation squadron',
    );
    expect(got('unknown sniper team')).toBe('10011000111215000000 table Unknown sniper team');
    expect(got('enemy air defence battery')).toBe(
      '10061000151301000000 table Enemy air defence battery',
    );
    expect(got('friendly signals squadron hq')).toBe(
      '10031002151110000000 table Friendly signals squadron headquarters',
    );
    expect(got('enemy bridge layer')).toBe('10061500001301000000 table Enemy bridge layer');
    expect(got('friendly frigate')).toBe('10033000001202040000 table Friendly frigate');
    expect(got('enemy division hq')).toBe('10061002210000000000 none Enemy division headquarters');
    expect(got('friendly checkpoint')).toBe('10032500001303000000 table Friendly checkpoint');
  });

  it('keeps what the text does not mention from the base code', () => {
    const base = '10061000141205000000';
    expect(resolveUnitDescription('mortar', { base }).sidc).toBe('10061000001308000000');
    expect(resolveUnitDescription('mortar platoon', { base }).sidc).toBe('10061000141308000000');
    expect(resolveUnitDescription('field hospital', { base }).sidc).toBe('10061000001614004400');
    expect(resolveUnitDescription('friendly', { base }).sidc).toBe('10031000141205000000');
    expect(resolveUnitDescription('company', { base }).sidc).toBe('10061000151205000000');
    expect(resolveUnitDescription('infantry', { base }).sidc).toBe('10061000141211000000');
    expect(resolveUnitDescription('', { base }).sidc).toBe(base);
    expect(resolveUnitDescription('').sidc).toBe(BLANK_SIDC);
    // Without the table only the simple set is understood, as before.
    expect(resolveUnitDescription('friendly mortar section', { table: null }).sidc).toBe(
      '10031000131303000000',
    );
    expect(resolveUnitDescription('neutral field hospital', { table: null }).source).toBe('none');
  });
});

describe('editing a code', () => {
  it('sets parts', () => {
    const sidc = '10031000141211000000';
    expect(setSidcPart(sidc, 'identity', '6')).toBe('10061000141211000000');
    expect(setSidcPart(sidc, 'status', '1')).toBe('10031010141211000000');
    expect(setSidcPart(sidc, 'amplifier', '16')).toBe('10031000161211000000');
    expect(setSidcPart(sidc, 'entity', '130800')).toBe('10031000141308000000');
    expect(setSidcPart(sidc, 'modifier2', '01')).toBe('10031000141211000001');
    expect(setSidcPart(sidc, 'context', '1')).toBe('10131000141211000000');
    // The wrong number of digits, or not a code: unchanged.
    expect(setSidcPart(sidc, 'identity', '66')).toBe(sidc);
    expect(setSidcPart('SFGPUCI----D---', 'identity', '6')).toBe('SFGPUCI----D---');
    // Changing the symbol set clears what belonged to the old one.
    expect(setSidcPart('10061002141211000001', 'symbolSet', '15')).toBe('10061500000000000000');
    expect(setSidcPart(sidc, 'identity', '3')).toBe(sidc);
    const thirty = '130310000012110000000000000000';
    expect(setSidcPart(thirty, 'identity', '6')).toBe('130610000012110000000000000000');
  });

  it('sets the symbol, keeping what the new set can carry', () => {
    expect(setSidcSymbol('10061012141205000000', { set: '10', entity: '130800' })).toBe(
      '10061012141308000000',
    );
    expect(setSidcSymbol('10061013141205000000', { set: '15', entity: '120200' })).toBe(
      '10061511001202000000',
    );
    expect(setSidcSymbol('10031500331202000000', { set: '15', entity: '120103' })).toBe(
      '10031500331201030000',
    );
    expect(setSidcSymbol('10031500331202000000', { set: '10', entity: '121100' })).toBe(
      '10031000001211000000',
    );
    expect(setSidcSymbol('nonsense', { set: '01', entity: '110200', m1: '01' })).toBe(
      '10030100001102000100',
    );
  });

  it('reads and sets flags and sides', () => {
    expect(sidcFlags('10031007141211000000')).toEqual({ hq: true, taskForce: true, dummy: true });
    expect(sidcFlags('10031000141211000000')).toEqual({
      hq: false,
      taskForce: false,
      dummy: false,
    });
    expect(setSidcFlags('10031000141211000000', { hq: true })).toBe('10031002141211000000');
    expect(setSidcFlags('10031002141211000000', { taskForce: true })).toBe('10031006141211000000');
    expect(setSidcFlags('10031006141211000000', { hq: false })).toBe('10031004141211000000');
    expect(sidcAffiliation('10051000141211000000')).toBe('H');
    expect(sidcAffiliation('nope')).toBeNull();
    expect(setSidcAffiliation('10051000141211000000', 'N')).toBe('10041000141211000000');
    expect(makeSidc()).toBe(BLANK_SIDC);
    expect(makeSidc({ identity: '6', entity: '1205', amplifier: '14' })).toBe(
      '10061000140012050000',
    );
    expect(joinSidc(splitSidc('10031007141211000102')!)).toBe('10031007141211000102');
    expect(toNumberSidc('SFGPUCI----D---')).toBe('10031000141211000000');
    expect(toNumberSidc(' 1003 1000 1412 1100 0000 ')).toBe('10031000141211000000');
    expect(toNumberSidc('rubbish')).toBeNull();
  });

  it('lists the choices for each part', () => {
    const unit = '10031000141205000000';
    expect(sidcOptions(unit, 'identity').map((o) => o.code)).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
    expect(sidcOptions('10131000141205000000', 'identity')[6]!.name).toBe('Faker');
    const sizes = sidcOptions(unit, 'amplifier');
    expect(sizes[0]).toEqual({ code: '00', name: 'No size mark' });
    expect(sizes.find((o) => o.code === '14')).toEqual({ code: '14', name: 'Troop', hint: '●●●' });
    expect(sizes.find((o) => o.code === '15')!.name).toBe('Squadron');
    expect(sizes.some((o) => o.code === '33')).toBe(false);
    const tank = '10031500001202000000';
    expect(sidcOptions(tank, 'amplifier').map((o) => o.name)).toContain('Tracked');
    expect(sidcOptions(tank, 'hq').map((o) => o.code)).toEqual(['0', '1']);
    expect(sidcOptions(unit, 'hq')).toHaveLength(8);
    expect(sidcOptions(unit, 'symbolSet').some((o) => o.code === '60')).toBe(false);
    expect(sidcOptions(unit, 'symbolSet', { standard: '2525' }).some((o) => o.code === '60')).toBe(
      true,
    );
    const entities = sidcOptions(unit, 'entity');
    expect(entities.find((o) => o.code === '130800')).toMatchObject({
      name: 'Mortar',
      level: 1,
      selectable: true,
    });
    expect(
      sidcOptions(unit, 'entity', { standard: '2525' }).find((o) => o.code === '120500')!.name,
    ).toContain('Armor/');
    // Only the point symbols of the control-measure set can be chosen.
    const points = sidcOptions('10032500000000000000', 'entity');
    expect(points.find((o) => o.code === '130300')!.selectable).toBe(true);
    expect(points.some((o) => o.code === '110100')).toBe(false);
    expect(sidcOptions(unit, 'modifier1')[0]).toEqual({ code: '00', name: 'None' });
    expect(sidcOptions(unit, 'modifier1').length).toBeGreaterThan(80);
    expect(sidcOptions(unit, 'entity', { table: null })).toEqual([]);
    expect(sidcOptions('nope', 'identity')).toEqual([]);
  });
});

describe('letter codes', () => {
  it('round-trips every simple unit through the letter form', () => {
    for (const d of allSimpleUnits()) {
      const number = descriptorToSidc(d);
      const letter = letterSidc(d);
      expect(numberToLetterSidc(number, table)).toEqual({ sidc: letter, exact: true });
      expect(letterToNumberSidc(letter, table)).toEqual({ sidc: number, exact: true });
    }
  });

  it('agrees with convert-symbology on every function id, with varied positions', () => {
    const sides = 'PUAFNSHGWMDLJK';
    const statuses = 'PACDXF';
    const amps = ['--', '-D', 'A-', 'BF', 'E-', 'FH', '-K', 'DE'];
    let n = 0;
    for (const key of Object.keys(table.letters.entities)) {
      const scheme = key[0]!;
      const letter = `${scheme}${sides[n % sides.length]}${key[1]}${statuses[n % statuses.length]}${key.slice(2)}${scheme === 'G' ? '--' : amps[n % amps.length]}---`;
      const theirs = convert.convertLetterSidc2NumberSidc(letter);
      const ours = letterToNumberSidc(letter, table);
      expect(theirs.success, letter).toBe(true);
      if (ours?.sidc !== theirs.sidc)
        throw new Error(`${letter}: ours ${ours?.sidc}, theirs ${theirs.sidc}`);
      n++;
    }
    expect(n).toBeGreaterThan(1500);
    // Mobility on equipment.
    expect(letterToNumberSidc('SFGPEVAT--MQ---', table)!.sidc.slice(7, 10)).toBe('033');
  }, 60_000);

  it('round-trips number to letter to number wherever a letter form exists', () => {
    let n = 0;
    for (const set of table.sets) {
      for (const row of set.entities) {
        const sidc = makeSidc({
          identity: '6',
          symbolSet: set.code,
          status: '1',
          entity: row.code,
        });
        const letter = numberToLetterSidc(sidc, table);
        if (!letter?.exact) continue;
        expect(letter.sidc).toMatch(/^[A-Z][A-Z-]{14}$/);
        expect(letterToNumberSidc(letter.sidc, table)!.sidc, `${sidc} via ${letter.sidc}`).toBe(
          sidc,
        );
        n++;
      }
    }
    expect(n).toBeGreaterThan(600);
    expect(numberToLetterSidc('10031000141211009900', table)).toEqual({
      sidc: 'SFGPUCI----D---',
      exact: false,
    });
    expect(numberToLetterSidc('10036000001101000000', table)).toBeNull();
    // An unknown function id falls back to the nearest broader one.
    expect(letterToNumberSidc('SFGPUCIQQ------', table)).toEqual({
      sidc: '10031000001211000000',
      exact: false,
    });
    expect(letterToNumberSidc('QQQQQQQQQQQQQQQ', table)).toBeNull();
  }, 60_000);
});

describe('backwards compatibility', () => {
  it('explains every simple unit exactly as before, with the table loaded', () => {
    for (const d of allSimpleUnits()) {
      const sidc = descriptorToSidc(d);
      expect(explainUnit({ sidc })).toEqual(explainDescriptor(d));
      expect(explainUnit({ sidc })).toEqual(explainUnit({ sidc }, { table: null }));
      expect(unitTitle(sidc)).toBe(unitTitle(d));
      // The general explanation reaches the same title by its own route.
      expect(explainSidc(sidc).title).toBe(unitTitle(d));
      expect(explainSidc(sidc).issues).toEqual([]);
    }
    for (const fn of Object.keys(ARMS) as Arm[]) {
      for (const ech of ['sec', 'pl', 'coy', 'bn', 'regt', 'bde'] as Echelon[]) {
        expect(explainSidc(descriptorToSidc({ a: 'F', fn, ech })).does).toBe(ARMS[fn].does);
      }
    }
  });

  it('explains and draws the demo board exactly as before', () => {
    const units = seedBoard().items.filter(isUnit);
    expect(units.length).toBeGreaterThan(5);
    for (const unit of units) {
      expect(explainUnit(unit)).toEqual(explainUnit(unit, { table: null }));
      expect(renderSymbol(unit.sidc).valid).toBe(true);
    }
  });

  it('gives codes outside the simple set real names once the table is loaded', () => {
    expect(unitTitle('10031000211211000000', { table: null })).toBe('Friendly land unit, division');
    expect(unitTitle('10031000211211000000')).toBe('Friendly infantry division');
    const x = explainUnit({ sidc: '10041000001614004400', designation: '22' });
    expect(x.title).toBe('Neutral field hospital');
    expect(x.simple).toBe(false);
    expect(x.does).toContain('deployed hospital');
    expect(x.parts.map((p) => p.key)).toEqual(['Frame', 'Icon', 'Top of icon', 'Outline', 'Right']);
    expect(x.parts[0]).toEqual({
      key: 'Frame',
      value: 'Square, green',
      meaning: 'Neutral. The frame shape alone tells you, even in black and white.',
    });
    const hq = explainUnit({ sidc: '10121006211211000000' });
    expect(hq.parts.map((p) => p.key)).toEqual([
      'Frame',
      'Icon',
      'Above',
      'Outline',
      'Staff',
      'Bracket',
      'Context',
    ]);
    expect(hq.parts[0]!.value).toBe('Rectangle, blue, dashed');
    expect(explainUnit({ sidc: 'nonsense' }).title).toBe('Unknown symbol');
    // With 2525 conventions the simple set uses American size names.
    expect(explainUnit({ sidc: '10061000141205000000' }, { standard: '2525' }).title).toBe(
      'Enemy tank platoon',
    );
  });
});
