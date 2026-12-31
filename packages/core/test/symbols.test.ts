import ms from 'milsymbol';
import { describe, expect, it } from 'vitest';
import type { Arm, UnitDescriptor } from '../src/index.js';
import {
  AFFILIATIONS,
  ARMS,
  ECHELONS,
  allSimpleUnits,
  descriptorToSidc,
  echName,
  explainDescriptor,
  explainUnit,
  isValidSidc,
  letterSidc,
  parseUnitDescription,
  readSidc,
  renderSymbol,
  renderUnitSymbol,
  sidcToDescriptor,
  unitTitle,
} from '../src/index.js';

describe('ported from the prototype (test/symbols.test.mjs)', () => {
  it('reads typed descriptions', () => {
    expect(parseUnitDescription('enemy tank platoon')).toEqual({ a: 'H', fn: 'armour', ech: 'pl' });
    expect(parseUnitDescription('friendly armoured infantry company HQ')).toEqual({
      a: 'F',
      fn: 'mech',
      ech: 'coy',
      hq: true,
    });
    expect(parseUnitDescription('Recce section')).toEqual({ fn: 'recce', ech: 'sec' });
    expect(parseUnitDescription('enemy artillery battery').fn).toBe('arty');
    expect(parseUnitDescription('enemy artillery battery').ech).toBe('coy');
    expect(parseUnitDescription('anti-tank section').fn).toBe('at');
  });

  it('writes the letter-based 2525C code', () => {
    expect(letterSidc({ a: 'F', fn: 'inf', ech: 'coy' })).toBe('SFGPUCI----E---');
    expect(letterSidc({ a: 'H', fn: 'armour', ech: 'pl', planned: true, hq: true })).toBe(
      'SHGAUCA---AD---',
    );
    expect(letterSidc({ a: 'F', fn: 'inf', ech: 'coy' })).toHaveLength(15);
  });

  it('titles units with British names', () => {
    expect(unitTitle({ a: 'H', fn: 'armour', ech: 'pl' })).toBe('Enemy tank troop');
    expect(unitTitle({ a: 'F', fn: 'arty', ech: 'coy' })).toBe('Friendly artillery battery');
    expect(unitTitle({ a: 'F', fn: 'mech', ech: 'bn', hq: true })).toBe(
      'Friendly mechanised infantry battalion headquarters',
    );
  });

  it('explains a symbol, including its name on the right', () => {
    const x = explainDescriptor({ a: 'N', fn: 'med', ech: 'sec' }, 'M');
    expect(x.parts.some((p) => p.key === 'Right')).toBe(true);
  });

  it('draws an SVG', () => {
    expect(renderSymbol(descriptorToSidc({ a: 'U', fn: 'eng', ech: 'bde' })).svg).toMatch(/^<svg/);
  });
});

describe('more parsing', () => {
  it('only sets what the text mentions', () => {
    expect(parseUnitDescription('')).toEqual({});
    expect(parseUnitDescription('something else entirely')).toEqual({});
    expect(parseUnitDescription('planned hostile sapper squadron')).toEqual({
      a: 'H',
      fn: 'eng',
      ech: 'coy',
      planned: true,
    });
    expect(parseUnitDescription('Neutral medical section.')).toEqual({
      a: 'N',
      fn: 'med',
      ech: 'sec',
    });
    expect(parseUnitDescription('unknown logistics battalion')).toEqual({
      a: 'U',
      fn: 'log',
      ech: 'bn',
    });
    expect(parseUnitDescription('our infantry brigade headquarters')).toEqual({
      a: 'F',
      fn: 'inf',
      ech: 'bde',
      hq: true,
    });
    expect(parseUnitDescription('mechanized regiment')).toEqual({ fn: 'mech', ech: 'regt' });
  });
});

describe('British echelon names', () => {
  it('depend on the arm', () => {
    const names = (fn: Arm) =>
      (['sec', 'pl', 'coy', 'bn', 'regt', 'bde'] as const).map((e) => echName(fn, e));
    expect(names('inf')).toEqual([
      'section',
      'platoon',
      'company',
      'battalion',
      'group',
      'brigade',
    ]);
    expect(names('armour')).toEqual([
      'section',
      'troop',
      'squadron',
      'regiment',
      'group',
      'brigade',
    ]);
    expect(names('recce')).toEqual([
      'section',
      'troop',
      'squadron',
      'regiment',
      'group',
      'brigade',
    ]);
    expect(names('arty')).toEqual([
      'section',
      'platoon',
      'battery',
      'regiment',
      'group',
      'brigade',
    ]);
    expect(names('eng')).toEqual(['section', 'platoon', 'company', 'regiment', 'group', 'brigade']);
    expect(names('mech')[3]).toBe('battalion');
  });
});

describe('descriptor to SIDC and back', () => {
  const all = allSimpleUnits();

  it('covers 4 sides x 9 arms x 6 sizes x HQ x planned', () => {
    expect(Object.keys(AFFILIATIONS)).toHaveLength(4);
    expect(Object.keys(ARMS)).toHaveLength(9);
    expect(Object.keys(ECHELONS)).toHaveLength(6);
    expect(all).toHaveLength(4 * 9 * 6 * 2 * 2);
  });

  it('writes the expected 20-digit codes', () => {
    expect(descriptorToSidc({ a: 'F', fn: 'inf', ech: 'coy' })).toBe('10031000151211000000');
    expect(descriptorToSidc({ a: 'F', fn: 'mech', ech: 'coy', hq: true })).toBe(
      '10031002151211020000',
    );
    expect(descriptorToSidc({ a: 'H', fn: 'armour', ech: 'pl', planned: true, hq: true })).toBe(
      '10061012141205000000',
    );
    expect(descriptorToSidc({ a: 'N', fn: 'med', ech: 'sec' })).toBe('10041000131613000000');
    expect(descriptorToSidc({ a: 'U', fn: 'log', ech: 'bde' })).toBe('10011000181634000000');
    expect(descriptorToSidc({ a: 'F', fn: 'recce' })).toBe('10031000001213000000');
  });

  it('gives every simple unit its own code and reads it back exactly', () => {
    const codes = new Set<string>();
    for (const d of all) {
      const sidc = descriptorToSidc(d);
      expect(sidc).toMatch(/^\d{20}$/);
      codes.add(sidc);
      expect(sidcToDescriptor(sidc)).toEqual(d);
      const letters = letterSidc(d);
      expect(letters).toMatch(/^[A-Z-]{15}$/);
      expect(sidcToDescriptor(letters)).toEqual(d);
    }
    expect(codes.size).toBe(all.length);
  });

  it('returns null for codes the simple set cannot express', () => {
    expect(sidcToDescriptor('10031000211211000000')).toBeNull(); // division
    expect(sidcToDescriptor('10031500001201000000')).toBeNull(); // land equipment
    expect(sidcToDescriptor('10131000151211000000')).toBeNull(); // exercise context
    expect(sidcToDescriptor('10031004151211000000')).toBeNull(); // task force
    expect(sidcToDescriptor('10031000151211009800')).toBeNull(); // modifier
    expect(sidcToDescriptor('10031000151299000000')).toBeNull(); // unknown entity
    expect(sidcToDescriptor('SFAPMF---------')).toBeNull(); // air
    expect(sidcToDescriptor('not a code')).toBeNull();
    expect(sidcToDescriptor('')).toBeNull();
  });

  it('every simple code is valid in milsymbol, under both standards', () => {
    for (const d of all) {
      const sidc = descriptorToSidc(d);
      expect(isValidSidc(sidc), sidc).toBe(true);
      expect(renderSymbol(sidc, { standard: 'APP6' }).valid, sidc).toBe(true);
      expect(renderSymbol(sidc, { standard: '2525' }).valid, sidc).toBe(true);
      expect(isValidSidc(letterSidc(d)), letterSidc(d)).toBe(true);
    }
  });

  it('milsymbol reads each code the way the descriptor meant it', () => {
    const affiliation = { F: 'Friend', H: 'Hostile', N: 'Neutral', U: 'Unknown' } as const;
    const echelon = {
      sec: 'Section',
      pl: 'Platoon/detachment',
      coy: 'Company/battery/troop',
      bn: 'Battalion/squadron',
      regt: 'Regiment/group',
      bde: 'Brigade',
    } as const;
    for (const d of all) {
      const meta = new ms.Symbol(descriptorToSidc(d)).getMetadata();
      expect(meta.affiliation).toBe(affiliation[d.a]);
      expect(meta.echelon).toBe(echelon[d.ech!]);
      expect(meta.headquarters).toBe(!!d.hq);
      expect(!!meta.notpresent).toBe(!!d.planned);
      expect(meta.dimension).toBe('Ground');
      expect(meta.unit).toBe(true);
      expect(meta.taskForce).toBe(false);
      expect(meta.context).toBe('Reality');
      expect(meta.functionid.slice(0, 6)).toBe(ARMS[d.fn].entity);
    }
  });

  it('number codes draw the same symbol as the 2525C letter codes the prototype used', () => {
    // Line weight inside the icon differs between milsymbol's two icon sets; the shapes do not.
    const shape = (svg: string): string => svg.replace(/ stroke-width="[^"]*"/g, '');
    for (const d of all) {
      const number = new ms.Symbol(descriptorToSidc(d), { size: 30 }).asSVG();
      const letter = new ms.Symbol(letterSidc(d), { size: 30 }).asSVG();
      expect(shape(number), descriptorToSidc(d)).toBe(shape(letter));
    }
  });

  it('each arm has its own icon', () => {
    const drawings = new Set(
      (Object.keys(ARMS) as Arm[]).map((fn) => renderSymbol(descriptorToSidc({ a: 'F', fn })).svg),
    );
    expect(drawings.size).toBe(9);
  });
});

describe('renderSymbol', () => {
  it('returns a real SVG with size and anchor for several codes', () => {
    for (const sidc of [
      '10031000151211000000', // friendly infantry company
      '10061012141205000000', // hostile planned armour platoon HQ
      '10041000131613000000', // neutral medical section
      '10011000181634000000', // unknown supply brigade
      '10031500001201000000', // friendly land equipment
      '10030100001101000000', // friendly air, military fixed wing
      'SFGPUCI----E---', // letter-based friendly infantry company
    ]) {
      const r = renderSymbol(sidc);
      expect(r.valid, sidc).toBe(true);
      expect(r.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), sidc).toBe(true);
      expect(r.svg.endsWith('</svg>')).toBe(true);
      expect(r.svg).toContain('<path');
      expect(r.width).toBeGreaterThan(20);
      expect(r.height).toBeGreaterThan(20);
      expect(r.anchor.x).toBeGreaterThan(0);
      expect(r.anchor.x).toBeLessThanOrEqual(r.width);
      expect(r.anchor.y).toBeGreaterThan(0);
      expect(r.anchor.y).toBeLessThanOrEqual(r.height);
      expect(r.svg).toContain(`width="${r.width}"`);
    }
  });

  it('flags codes milsymbol does not know, but still draws something', () => {
    const r = renderSymbol('10031000009999990000');
    expect(r.valid).toBe(false);
    expect(r.svg).toMatch(/^<svg/);
    expect(isValidSidc('10031000009999990000')).toBe(false);
    expect(renderSymbol('garbage').valid).toBe(false);
  });

  it('scales with size', () => {
    const small = renderSymbol('10031000001211000000', { size: 20 });
    const big = renderSymbol('10031000001211000000', { size: 40 });
    expect(big.width).toBeCloseTo(small.width * 2, 1);
    expect(big.height).toBeCloseTo(small.height * 2, 1);
  });

  it('anchors a plain unit at its centre and a headquarters at the foot of its staff', () => {
    const plain = renderSymbol('10031000001211000000');
    expect(plain.anchor.x).toBeCloseTo(plain.width / 2, 1);
    expect(plain.anchor.y).toBeCloseTo(plain.height / 2, 1);
    const hq = renderSymbol('10031002001211000000');
    expect(hq.height).toBeGreaterThan(plain.height);
    expect(hq.anchor.x).toBeLessThan(hq.width / 4);
    expect(hq.anchor.y).toBeGreaterThan(hq.height * 0.9);
  });

  it('draws the designation, higher formation and other amplifiers', () => {
    const bare = renderSymbol('10031000151211000000');
    const named = renderSymbol('10031000151211000000', {
      designation: 'B',
      higher: '1 KESTREL',
      mods: { quantity: '12', staffComments: 'RESERVE', notAnAmplifier: 'ignored', sidc: 'x' },
    });
    expect(bare.svg).not.toContain('<text');
    expect(named.svg).toContain('>B<');
    expect(named.svg).toContain('>1 KESTREL<');
    expect(named.svg).toContain('>12<');
    expect(named.svg).toContain('>RESERVE<');
    expect(named.svg).not.toContain('ignored');
    expect(named.valid).toBe(true);
    expect(named.width).toBeGreaterThan(bare.width);
    const quiet = renderSymbol('10031000151211000000', { designation: 'B', text: false });
    expect(quiet.svg).not.toContain('<text');
  });

  it('draws a board unit with its own text', () => {
    const unit = {
      sidc: '10031000141211020000',
      designation: '2',
      higher: 'B Coy',
      mods: { additionalInformation: 'LEAD' },
    };
    const r = renderUnitSymbol(unit, { size: 24 });
    expect(r.svg).toContain('>2<');
    expect(r.svg).toContain('>B Coy<');
    expect(r.svg).toContain('>LEAD<');
    expect(renderUnitSymbol(unit, { designation: 'X' }).svg).toContain('>X<');
  });

  it('passes other style options through to milsymbol', () => {
    const mono = renderSymbol('10031000151211000000', { style: { monoColor: '#123456' } });
    expect(mono.svg).toContain('#123456');
  });
});

describe('readSidc', () => {
  it('reads number-based codes', () => {
    expect(readSidc('10061012141205000000')).toEqual({
      format: 'number',
      identity: 'hostile',
      affiliation: 'H',
      context: 'reality',
      symbolSet: '10',
      symbolSetName: 'Land unit',
      status: 'planned',
      hq: true,
      taskForce: false,
      dummy: false,
      echelon: { code: '14', name: 'Platoon or detachment', mark: '●●●' },
      entity: '120500',
    });
    const div = readSidc('10121006211211000000')!;
    expect(div.context).toBe('exercise');
    expect(div.identity).toBe('assumed friend');
    expect(div.affiliation).toBe('F');
    expect(div.hq).toBe(true);
    expect(div.taskForce).toBe(true);
    expect(div.dummy).toBe(false);
    expect(div.echelon?.name).toBe('Division');
    expect(readSidc('10030100001101000000')?.symbolSetName).toBe('Air');
    expect(readSidc('10039900000000000000')?.symbolSetName).toBe('Symbol set 99');
    expect(readSidc('10031000000000000000')?.echelon).toBeNull();
  });

  it('agrees with milsymbol on the flags of number-based codes', () => {
    for (const flags of '01234567') {
      for (const identity of '0123456') {
        const sidc = `100${identity}100${flags}161211000000`;
        const info = readSidc(sidc)!;
        const meta = new ms.Symbol(sidc).getMetadata();
        expect(info.hq, sidc).toBe(meta.headquarters);
        expect(info.taskForce, sidc).toBe(meta.taskForce);
        expect(info.dummy, sidc).toBe(!!(meta as unknown as { feintDummy?: boolean }).feintDummy);
        const frame = { F: 'Friend', H: 'Hostile', N: 'Neutral', U: 'Unknown' }[info.affiliation];
        expect(frame, sidc).toBe(meta.affiliation);
      }
    }
  });

  it('reads letter-based codes', () => {
    const info = readSidc('SHGAUCA---AD---')!;
    expect(info.format).toBe('letter');
    expect(info.identity).toBe('hostile');
    expect(info.status).toBe('planned');
    expect(info.hq).toBe(true);
    expect(info.echelon?.name).toBe('Platoon or detachment');
    expect(info.symbolSetName).toBe('Land');
    expect(info.entity).toBe('UCA---');
    expect(readSidc('sfapmf---------')?.symbolSetName).toBe('Air');
    expect(readSidc('SFGPUCI---EI---')?.taskForce).toBe(true);
    expect(readSidc('SFGPUCI---EI---')?.echelon?.name).toBe('Division');
  });

  it('returns null for anything else', () => {
    expect(readSidc('')).toBeNull();
    expect(readSidc('1003')).toBeNull();
    expect(readSidc('hello world')).toBeNull();
  });
});

describe('explainUnit', () => {
  it("explains a simple unit in the prototype's words", () => {
    const x = explainUnit({ sidc: '10061012141205000000', designation: '3' });
    expect(x.simple).toBe(true);
    expect(x.title).toBe('Enemy planned tank troop headquarters');
    expect(x.sidc).toBe('10061012141205000000');
    expect(x.letterSidc).toBe('SHGAUCA---AD---');
    expect(x.parts).toEqual([
      {
        key: 'Frame',
        value: 'Diamond, red',
        meaning: 'Enemy. The frame shape alone tells you, even in black and white.',
      },
      { key: 'Icon', value: 'Oval, like a track seen from the side', meaning: 'Armour. Tanks.' },
      { key: 'Above', value: '●●●', meaning: 'Troop: about 30 people.' },
      { key: 'Outline', value: 'Dashed', meaning: 'Planned or expected, not there yet.' },
      {
        key: 'Staff',
        value: 'Line down from the frame',
        meaning: 'This is the headquarters of that unit.',
      },
      { key: 'Right', value: '3', meaning: 'Its own name (unique designation).' },
    ]);
  });

  it('matches explainDescriptor for every simple unit', () => {
    for (const d of allSimpleUnits()) {
      const fromCode = explainUnit({ sidc: descriptorToSidc(d) });
      expect(fromCode).toEqual(explainDescriptor(d));
      expect(fromCode.title).toBe(unitTitle(d));
      expect(unitTitle(descriptorToSidc(d))).toBe(unitTitle(d));
      expect(fromCode.parts.map((p) => p.key)).toEqual([
        'Frame',
        'Icon',
        'Above',
        'Outline',
        ...(d.hq ? ['Staff'] : []),
      ]);
    }
  });

  it('accepts a simple letter code and reports the number code', () => {
    const x = explainUnit({ sidc: 'SFGPUCI----E---' });
    expect(x.simple).toBe(true);
    expect(x.title).toBe('Friendly infantry company');
    expect(x.sidc).toBe('10031000151211000000');
    expect(x.letterSidc).toBe('SFGPUCI----E---');
  });

  it('handles a simple unit with no size', () => {
    const d: UnitDescriptor = { a: 'F', fn: 'eng' };
    expect(unitTitle(d)).toBe('Friendly engineer unit');
    expect(explainDescriptor(d).parts.map((p) => p.key)).toEqual(['Frame', 'Icon', 'Outline']);
  });

  it('falls back to a structural explanation outside the simple set', () => {
    const x = explainUnit({ sidc: '10121006211211000000', designation: '3 DIV' });
    expect(x.simple).toBe(false);
    expect(x.letterSidc).toBeNull();
    expect(x.sidc).toBe('10121006211211000000');
    expect(x.title).toBe('Assumed friendly land unit, division headquarters');
    const part = (key: string) => x.parts.find((p) => p.key === key);
    expect(part('Frame')?.value).toBe('Rectangle, blue');
    expect(part('Frame')?.meaning).toContain('Assumed friendly');
    expect(part('Icon')?.meaning).toContain('121100');
    expect(part('Above')).toEqual({ key: 'Above', value: 'XX', meaning: 'Division.' });
    expect(part('Outline')?.value).toBe('Solid');
    expect(part('Staff')).toBeDefined();
    expect(part('Bracket')).toBeDefined();
    expect(part('Context')?.value).toBe('Exercise');
    expect(part('Right')?.value).toBe('3 DIV');

    const air = explainUnit({ sidc: '10060100001101000000' });
    expect(air.title).toBe('Enemy air');
    expect(air.parts[0]).toMatchObject({ key: 'Frame', value: 'Red' });
    expect(air.parts.some((p) => p.key === 'Above')).toBe(false);

    const damaged = explainUnit({ sidc: '10031030161205000000' });
    expect(damaged.title).toBe('Friendly land unit, battalion or squadron');
    expect(damaged.parts.find((p) => p.key === 'Status')?.value).toBe('Damaged');

    expect(unitTitle('10031000211211000000')).toBe('Friendly land unit, division');
    expect(explainUnit({ sidc: 'SFAPMF---------' }).title).toBe('Friendly air');
    expect(explainUnit({ sidc: 'SFAPMF---------' }).letterSidc).toBe('SFAPMF---------');
  });

  it('never throws on text that is not a code', () => {
    const x = explainUnit({ sidc: 'nonsense' });
    expect(x.title).toBe('Unknown symbol');
    expect(x.simple).toBe(false);
    expect(x.parts).toHaveLength(1);
    expect(unitTitle('nonsense')).toBe('Unknown symbol');
  });
});
