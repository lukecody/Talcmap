import {
  addGraphic,
  addUnit,
  createBoard,
  descriptorToSidc,
  isUnit,
  moveUnit,
  seedBoard,
  trainingAreaToLonLat as point,
  updatePhase,
} from '@talcmap/core';
import type { Board, UnitDescriptor } from '@talcmap/core';
import { assign, setTask } from './model.js';

const symbols: UnitDescriptor[] = [
  { a: 'F', fn: 'inf', ech: 'pl' },
  { a: 'H', fn: 'inf', ech: 'pl' },
  { a: 'N', fn: 'inf', ech: 'pl' },
  { a: 'U', fn: 'inf', ech: 'pl' },
  { a: 'F', fn: 'med', ech: 'sec' },
  { a: 'F', fn: 'eng', ech: 'pl' },
  { a: 'F', fn: 'log', ech: 'coy' },
  { a: 'F', fn: 'recce', ech: 'bn', hq: true },
];

function sampler(): Board {
  let b = createBoard({
    title: 'Reading symbols',
    sub: 'Frame, icon and size',
    talcs: ['Symbols'],
    phases: ['Compare'],
  });
  b = updatePhase(b, 'p0', {
    note: 'Compare the four frames across the top. Below, look for the icon inside each frame and the size mark above it. Open Learn mode to test yourself.',
  });
  for (const [index, descriptor] of symbols.entries()) {
    b = addUnit(b, {
      sidc: descriptorToSidc(descriptor),
      designation: String(index + 1),
      at: point([1700 + (index % 4) * 2200, index < 4 ? 2150 : 4900]),
    });
  }
  return b;
}

function relay(): Board {
  const start = point([1500, 5100]);
  const mid = point([4800, 3950]);
  const end = point([8000, 2250]);
  let b = createBoard({
    title: 'Exercise RIVER RELAY',
    sub: 'Planning a training walk',
    phases: ['Meet', 'Walk', 'Finish'],
  });
  b = { ...b, hHour: '2026-06-01T08:00:00.000Z', marking: { text: 'EXERCISE' } };
  b = updatePhase(b, 'p0', {
    offsetMin: -15,
    note: 'Check in at the start. Compare the times in the sync matrix.',
  });
  b = updatePhase(b, 'p1', {
    offsetMin: 0,
    note: 'Follow the marked course in pairs. Open the route card to check the length of each leg.',
  });
  b = updatePhase(b, 'p2', {
    offsetMin: 120,
    note: 'Meet at the finish and compare actual times against the route card.',
  });
  b = addGraphic(b, {
    talc: 't3',
    type: 'main-supply-route',
    name: 'WILLOW',
    pts: [start, point([2700, 4200]), mid, point([5400, 3150]), point([7100, 2900]), end],
  });
  b = addUnit(b, {
    id: 'lead',
    at: point([1100, 4200]),
    sidc: descriptorToSidc({ a: 'F', fn: 'log', ech: 'coy', hq: true }),
    designation: 'Control',
  });
  b = addUnit(b, {
    id: 'pair',
    at: start,
    sidc: descriptorToSidc({ a: 'F', fn: 'inf', ech: 'sec' }),
    designation: 'Walkers',
  });
  b = addUnit(b, {
    id: 'aid',
    at: point([8150, 2900]),
    sidc: descriptorToSidc({ a: 'F', fn: 'med', ech: 'sec' }),
    designation: 'First aid',
  });
  b = moveUnit(b, 'pair', 'p1', mid);
  b = moveUnit(b, 'pair', 'p2', end);
  b = assign(b, 'unit:pair', 'unit:lead');
  b = assign(b, 'unit:aid', 'unit:lead');
  b = setTask(b, 'unit:lead', 'p0', 'Take the register');
  b = setTask(b, 'unit:lead', 'p1', 'Start the clock');
  b = setTask(b, 'unit:pair', 'p0', 'Check the route card');
  b = setTask(b, 'unit:pair', 'p1', 'Record each leg');
  b = setTask(b, 'unit:pair', 'p2', 'Hand in times');
  return setTask(b, 'unit:aid', 'p2', 'Check everyone in');
}

/** Each example makes a fresh board on the built-in training ground. */
export const examples = [
  {
    title: 'Exercise RIVER RELAY',
    detail: 'Trace a training walk and compare the route card with the sync matrix.',
    icon: 'line',
    make: relay,
  },
  {
    title: 'Reading symbols',
    detail: 'Compare eight symbols, then test yourself in Learn mode.',
    icon: 'unit',
    make: sampler,
  },
  {
    title: 'Exercise IRON KESTREL',
    detail: 'Step through four phases of the original demo and practise briefing.',
    icon: 'play',
    make: () => seedBoard(),
  },
];

/** One flashcard per distinct visible symbol. A blank board gets the introductory set. */
export function studySet(b: Board): { codes: string[]; sample: boolean } {
  const shown = new Set(b.talcs.filter((t) => t.on).map((t) => t.id));
  const codes = Array.from(
    new Set(
      b.items
        .filter(isUnit)
        .filter((u) => shown.has(u.talc))
        .map((u) => u.sidc),
    ),
  );
  return codes.length
    ? { codes, sample: false }
    : { codes: symbols.map(descriptorToSidc), sample: true };
}
