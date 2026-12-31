// The demo board: an invented company attack across the Training Area. It is kept in its
// original version 1 form (the prototype's seed) and migrated on the way out, which also keeps the
// migration honest.

import type { MigrateOptions, V1Board, V1Item } from './migrate.js';
import { parseBoard } from './parse.js';
import type { Board } from './types.js';

type XY = [number, number];

/** The demo board exactly as the prototype made it: version 1, positions in area metres. */
export function seedV1(): V1Board {
  let n = 0;
  const id = (): string => 's' + ++n;
  const U = (
    talc: string,
    a: string,
    fn: string,
    ech: string,
    des: string,
    higher: string,
    pos: Record<number, XY | null>,
    more: Record<string, unknown> = {},
  ): V1Item => ({
    id: id(),
    kind: 'unit',
    talc,
    a,
    fn,
    ech,
    des,
    higher,
    hq: false,
    planned: false,
    note: '',
    pos,
    ...more,
  });
  const G = (
    kind: string,
    talc: string,
    name: string,
    pts: XY[],
    more: Record<string, unknown> = {},
  ): V1Item => ({ id: id(), kind, talc, name, pts, from: 0, ...more });
  return {
    v: 1,
    title: 'Exercise IRON KESTREL',
    sub: 'B Coy group attack · Training Area 4',
    active: 't1',
    talcs: [
      { id: 't1', name: 'Own forces', on: true },
      { id: 't2', name: 'Enemy', on: true },
      { id: 't3', name: 'Control measures', on: true },
      { id: 't4', name: 'Chinagraph', on: true },
    ],
    phases: [
      {
        name: 'Assembly',
        note: 'B Coy group forms up in Ashcombe. The recce section screens forward towards Long Ridge.',
      },
      {
        name: 'Cross the SL',
        note: 'H-hour 0600. Platoons cross the start line and advance along Axis KESTREL to PL RED.',
      },
      {
        name: 'Seize OBJ FALCON',
        note: '1 and 2 Platoon clear Millbrook and secure the bridge. 3 Platoon gives fire support from the south bank.',
      },
      {
        name: 'Exploit to OBJ HAWK',
        note: '2 and 3 Platoon push onto Hartley Down. Expect enemy tanks from Fenwick: anti-tank section covers the road.',
      },
    ],
    // prettier-ignore
    items: [
      G('area', 't3', 'FALCON', [[4950, 3050], [5500, 2950], [5800, 3250], [5650, 3650], [5150, 3700], [4850, 3400]]),
      G('area', 't3', 'HAWK', [[6300, 2050], [6900, 1850], [7400, 2150], [7300, 2700], [6700, 2850], [6250, 2500]]),
      G('line', 't3', '', [[2750, 3850], [2850, 4800], [2950, 5900]], { type: 'sl' }),
      G('line', 't3', 'RED', [[4150, 2500], [4300, 4000], [4450, 5000], [4550, 6000]], { type: 'pl' }),
      G('line', 't3', 'BLUE', [[5950, 1300], [6050, 2900], [6150, 4100], [6300, 5200]], { type: 'pl' }),
      G('axis', 't3', 'KESTREL', [[2250, 4950], [3400, 4500], [4700, 3800], [6050, 3000], [6700, 2500]]),
      G('ink', 't4', '', [[5120, 3260], [5200, 3180], [5330, 3170], [5440, 3240], [5480, 3370], [5430, 3500], [5310, 3560], [5180, 3530], [5110, 3420], [5100, 3300], [5140, 3230]], { color: '#c8372d', from: 0 }),
      U('t1', 'F', 'mech', 'coy', 'B', '1 KESTREL', { 0: [1250, 5150], 1: [3000, 4650], 2: [4450, 4250], 3: [5600, 3750] }, { hq: true }),
      U('t1', 'F', 'mech', 'pl', '1', 'B Coy', { 0: [1850, 4950], 1: [3600, 4150], 2: [5050, 3300], 3: [5450, 3150] }),
      U('t1', 'F', 'mech', 'pl', '2', 'B Coy', { 0: [2250, 5250], 1: [3800, 4600], 2: [5450, 3500], 3: [6650, 2450] }),
      U('t1', 'F', 'mech', 'pl', '3', 'B Coy', { 0: [1700, 5500], 1: [3350, 5050], 2: [4800, 4150], 3: [7050, 2700] }),
      U('t1', 'F', 'recce', 'sec', 'R', 'B Coy', { 0: [3550, 5050], 1: [4900, 4500], 2: [5950, 3950], 3: [7700, 3200] }),
      U('t1', 'F', 'eng', 'sec', 'E', 'B Coy', { 0: [2450, 5700], 1: [3200, 5300], 2: [5250, 3600], 3: [5300, 3450] }),
      U('t1', 'F', 'at', 'sec', 'AT', 'B Coy', { 0: [1050, 5600], 2: [5700, 3900], 3: [6400, 3100] }, { planned: false }),
      U('t1', 'F', 'arty', 'coy', 'C', '4 RA', { 0: [600, 6250] }),
      U('t1', 'F', 'med', 'sec', 'M', 'B Coy', { 0: [900, 4850], 2: [3500, 4600] }),
      U('t2', 'H', 'inf', 'pl', '', '', { 0: [5650, 3150], 2: [6600, 2250], 3: null }),
      U('t2', 'H', 'inf', 'pl', '', '', { 0: [6950, 2350], 3: null }),
      U('t2', 'H', 'armour', 'pl', '', '', { 0: [8650, 2950], 3: [7750, 2750] }),
      U('t2', 'H', 'recce', 'sec', '', '', { 0: [4250, 5450], 1: null }),
      U('t2', 'H', 'arty', 'coy', '', '', { 0: [9400, 1300] }, { planned: true }),
    ],
  };
}

/**
 * The demo board as a version 2 board: Exercise IRON KESTREL, a company group attack in four
 * phases. Pass `id` and `now` for a repeatable result.
 */
export function seedBoard(options: MigrateOptions = {}): Board {
  return parseBoard(seedV1(), options);
}
