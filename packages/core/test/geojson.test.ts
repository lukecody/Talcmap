import { describe, expect, it } from 'vitest';
import type { Board } from '../src/index.js';
import {
  addGraphic,
  addInk,
  addItem,
  addLabel,
  boardToGeoJSON,
  geoJsonRing,
  isUnit,
  lonLatToTrainingArea,
  parseBoard,
  positionAt,
  seedBoard,
  toggleTalc,
  updateBoard,
  updatePhase,
  updateUnit,
} from '../src/index.js';
import { FIXED, unit } from './helpers.js';

const board = seedBoard(FIXED);
const byKind = (fc: ReturnType<typeof boardToGeoJSON>, kind: string) =>
  fc.features.filter((f) => f.properties['kind'] === kind);

describe('GeoJSON export: one phase', () => {
  const fc = boardToGeoJSON(board, { phase: 'p2' });

  it('is a feature collection named after the board and phase', () => {
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.name).toBe('Exercise IRON KESTREL · Seize OBJ FALCON');
    expect(fc.board).toEqual({
      id: 'b-test',
      title: 'Exercise IRON KESTREL',
      sub: 'B Coy group attack · Training Area 4',
    });
    expect(fc.phases).toEqual([
      { id: 'p2', index: 2, name: 'Seize OBJ FALCON', note: board.phases[2]!.note },
    ]);
    expect(JSON.parse(JSON.stringify(fc))).toEqual(fc);
  });

  it('has each unit on the board in that phase, where it stands, with its code', () => {
    const units = byKind(fc, 'unit');
    // 14 units, less the enemy recce section that left in phase 1.
    expect(units).toHaveLength(13);
    expect(units.some((f) => f.properties['id'] === 's20')).toBe(false);
    const hq = units.find((f) => f.properties['id'] === 's8')!;
    expect(hq.id).toBe('s8');
    expect(hq.geometry).toEqual({ type: 'Point', coordinates: unit(board, 's8').pos['p2'] });
    expect(
      lonLatToTrainingArea(hq.geometry.coordinates as [number, number]).map(Math.round),
    ).toEqual([4450, 4250]);
    expect(hq.properties).toEqual({
      kind: 'unit',
      id: 's8',
      sidc: '10031002151211020000',
      sidcLetter: 'SFGPUCIZ--AE---',
      title: 'Friendly mechanised infantry company headquarters',
      designation: 'B',
      higher: '1 KESTREL',
      note: '',
      talc: 'Own forces',
      phase: 'p2',
      phaseName: 'Seize OBJ FALCON',
      phaseIndex: 2,
    });
    // A unit with no move this phase is exported where it last stood.
    const battery = units.find((f) => f.properties['id'] === 's15')!;
    expect(battery.geometry.coordinates).toEqual(unit(board, 's15').pos['p0']);
  });

  it('has lines as LineStrings and objectives as closed anticlockwise Polygons', () => {
    const graphics = byKind(fc, 'graphic');
    expect(graphics).toHaveLength(6);
    const red = graphics.find((f) => f.properties['name'] === 'RED')!;
    expect(red.geometry.type).toBe('LineString');
    expect(red.geometry.coordinates).toHaveLength(4);
    expect(red.properties).toEqual({
      kind: 'graphic',
      id: 's4',
      type: 'phase-line',
      typeName: 'Phase line',
      name: 'RED',
      label: 'PL RED',
      side: 'friendly',
      status: 'present',
      symbolSet: '25',
      entity2525D: '140300',
      entity2525E: '140300',
      sidc: '10032500001403000000',
      talc: 'Control measures',
      from: 'p0',
      until: null,
    });
    const falcon = graphics.find((f) => f.properties['name'] === 'FALCON')!;
    expect(falcon.properties['label']).toBe('OBJ FALCON');
    expect(falcon.geometry.type).toBe('Polygon');
    const ring = (falcon.geometry.coordinates as number[][][])[0]!;
    expect(ring).toHaveLength(7);
    expect(ring[0]).toEqual(ring[6]);
    expect(geoJsonRing(ring)).toEqual(ring);
    const sl = graphics.find((f) => f.properties['type'] === 'start-line')!;
    expect(sl.properties['label']).toBe('SL');
    expect(graphics.find((f) => f.properties['type'] === 'axis')!.geometry.type).toBe('LineString');
  });

  it('has ink as a LineString with its colour', () => {
    const [stroke] = byKind(fc, 'ink');
    expect(stroke!.geometry.type).toBe('LineString');
    expect(stroke!.properties).toEqual({
      kind: 'ink',
      id: 's7',
      colour: '#c8372d',
      talc: 'Chinagraph',
      from: 'p0',
      until: null,
    });
  });

  it('leaves out graphics that do not show in the phase', () => {
    let b = addGraphic(board, {
      id: 'late',
      type: 'phase-line',
      name: 'GOLD',
      pts: [
        [0.01, 0.01],
        [0.02, 0.02],
      ],
      from: 'p3',
    });
    b = addLabel(b, { id: 'early', text: 'FUP', at: [0.01, 0.02], until: 'p1', colour: '#101012' });
    const at2 = boardToGeoJSON(b, { phase: 'p2' });
    expect(at2.features.some((f) => f.id === 'late' || f.id === 'early')).toBe(false);
    const at3 = boardToGeoJSON(b, { phase: 'p3' });
    expect(at3.features.some((f) => f.id === 'late')).toBe(true);
    const at0 = boardToGeoJSON(b, { phase: 'p0' });
    expect(at0.features.find((f) => f.id === 'early')).toEqual({
      type: 'Feature',
      id: 'early',
      geometry: { type: 'Point', coordinates: [0.01, 0.02] },
      properties: {
        kind: 'label',
        id: 'early',
        text: 'FUP',
        colour: '#101012',
        talc: 'Own forces',
        from: null,
        until: 'p1',
      },
    });
  });
});

describe('GeoJSON export: every phase', () => {
  const fc = boardToGeoJSON(board);

  it('lists the phases and names the collection after the board', () => {
    expect(fc.name).toBe('Exercise IRON KESTREL');
    expect(fc.phases.map((p) => [p.id, p.index, p.name])).toEqual([
      ['p0', 0, 'Assembly'],
      ['p1', 1, 'Cross the SL'],
      ['p2', 2, 'Seize OBJ FALCON'],
      ['p3', 3, 'Exploit to OBJ HAWK'],
    ]);
  });

  it('has one feature per unit per phase it is on the board in', () => {
    const units = byKind(fc, 'unit');
    let expected = 0;
    for (const u of board.items.filter(isUnit)) {
      for (const phase of board.phases) {
        const at = positionAt(board, u, phase.id);
        const feature = units.find((f) => f.id === `${u.id}@${phase.id}`);
        if (!at) {
          expect(feature).toBeUndefined();
          continue;
        }
        expected++;
        expect(feature!.geometry.coordinates).toEqual(at);
        expect(feature!.properties).toMatchObject({
          id: u.id,
          sidc: u.sidc,
          phase: phase.id,
          phaseName: phase.name,
        });
      }
    }
    // 14 units x 4 phases, less: s17 gone in p3, s18 gone in p3, s20 gone in p1, p2 and p3.
    expect(expected).toBe(14 * 4 - 5);
    expect(units).toHaveLength(expected);
    expect(new Set(fc.features.map((f) => f.id)).size).toBe(fc.features.length);
  });

  it('has each graphic and ink stroke once, with its span', () => {
    expect(byKind(fc, 'graphic')).toHaveLength(6);
    expect(byKind(fc, 'ink')).toHaveLength(1);
    expect(
      byKind(fc, 'graphic').every(
        (f) => f.properties['from'] === 'p0' && f.properties['until'] === null,
      ),
    ).toBe(true);
  });
});

describe('GeoJSON export: options and edge cases', () => {
  it('exports hidden talcs unless asked not to', () => {
    const hidden = toggleTalc(board, 't2', false);
    expect(byKind(boardToGeoJSON(hidden, { phase: 'p0' }), 'unit')).toHaveLength(14);
    const visible = boardToGeoJSON(hidden, { phase: 'p0', visibleOnly: true });
    expect(byKind(visible, 'unit')).toHaveLength(9);
    expect(visible.features.every((f) => f.properties['talc'] !== 'Enemy')).toBe(true);
  });

  it('rounds coordinates to the places asked for', () => {
    const fc = boardToGeoJSON(board, { phase: 'p0', places: 3 });
    const hq = fc.features.find((f) => f.id === 's8')!;
    expect(hq.geometry.coordinates).toEqual([0.011, 0.017]);
  });

  it('carries the marking, H-hour, phase times, amplifiers, style and props', () => {
    let b: Board = updateBoard(board, {
      marking: { text: 'EXERCISE' },
      hHour: '2026-06-01T06:00:00.000Z',
    });
    b = updatePhase(b, 'p1', { offsetMin: 0 });
    b = updateUnit(b, 's8', { mods: { quantity: '3' } });
    b = addGraphic(b, {
      id: 'styled',
      type: 'boundary',
      name: 'A',
      pts: [
        [0.01, 0.01],
        [0.02, 0.01],
      ],
      style: { colour: '#2f62d9' },
      props: { between: ['A Coy', 'B Coy'] },
    });
    b = addInk(b, {
      id: 'wide',
      pts: [
        [0.01, 0.01],
        [0.02, 0.02],
      ],
      width: 6,
    });
    const fc = boardToGeoJSON(b, { phase: 'p1' });
    expect(fc.board).toMatchObject({ marking: 'EXERCISE', hHour: '2026-06-01T06:00:00.000Z' });
    expect(fc.phases[0]).toMatchObject({ id: 'p1', offsetMin: 0 });
    expect(fc.features.find((f) => f.id === 's8')!.properties['mods']).toEqual({ quantity: '3' });
    expect(fc.features.find((f) => f.id === 'styled')!.properties).toMatchObject({
      colour: '#2f62d9',
      label: 'A',
      props: { between: ['A Coy', 'B Coy'] },
    });
    expect(fc.features.find((f) => f.id === 'wide')!.properties).toMatchObject({ width: 6 });
  });

  it('copes with non-simple codes, unknown graphic types, unknown kinds and degenerate shapes', () => {
    let b = updateUnit(board, 's8', { sidc: '10031000211211000000' });
    b = addGraphic(b, {
      id: 'new-type',
      type: 'future-thing',
      name: 'Q',
      pts: [
        [0.01, 0.01],
        [0.02, 0.01],
        [0.02, 0.02],
      ],
    });
    b = addGraphic(b, { id: 'dot', type: 'objective', name: 'P', pts: [[0.01, 0.01]] });
    b = addGraphic(b, {
      id: 'thin',
      type: 'objective',
      name: 'T',
      pts: [
        [0.01, 0.01],
        [0.02, 0.02],
      ],
    });
    b = addGraphic(b, { id: 'empty', type: 'phase-line', name: 'E', pts: [] });
    b = addItem(b, { id: 'ring', kind: 'range-ring', talc: 't1', centre: [0.01, 0.01] });
    const fc = boardToGeoJSON(b, { phase: 'p0' });
    const get = (id: string) => fc.features.find((f) => f.id === id);
    expect(get('s8')!.properties['title']).toBe('Friendly land unit, division');
    expect('sidcLetter' in get('s8')!.properties).toBe(false);
    expect(get('new-type')!.geometry.type).toBe('LineString');
    expect(get('new-type')!.properties).toMatchObject({
      type: 'future-thing',
      typeName: 'future-thing',
      label: 'Q',
    });
    expect(get('dot')!.geometry.type).toBe('Point');
    expect(get('thin')!.geometry.type).toBe('LineString');
    expect(get('empty')).toBeUndefined();
    expect(get('ring')).toBeUndefined();
  });

  it('treats a phase id that names no phase as no phase given: everything is exported', () => {
    expect(boardToGeoJSON(board, { phase: 'nope' })).toEqual(boardToGeoJSON(board));
  });

  it('works on the other sample board too', () => {
    const raw = {
      v: 1,
      title: 'T',
      talcs: [{ id: 't', name: 'Only', on: true }],
      phases: [{ name: 'One' }],
      items: [
        {
          id: 'a',
          kind: 'area',
          talc: 't',
          name: 'X',
          pts: [
            [0, 7000],
            [0, 6000],
            [1000, 6000],
          ],
        },
      ],
    };
    const fc = boardToGeoJSON(parseBoard(raw, FIXED));
    const ring = (fc.features[0]!.geometry.coordinates as number[][][])[0]!;
    // Given clockwise on the ground; written anticlockwise and closed.
    expect(ring).toEqual([
      [0, 0],
      [0.0089832, 0.0089832],
      [0, 0.0089832],
      [0, 0],
    ]);
  });
});

describe('geoJsonRing', () => {
  it('closes and winds rings anticlockwise without changing its input', () => {
    const cw = [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ];
    expect(geoJsonRing(cw)).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ]);
    expect(cw).toHaveLength(4);
    const ccw = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ];
    expect(geoJsonRing(ccw)).toEqual(ccw);
    expect(geoJsonRing([])).toEqual([]);
  });
});
