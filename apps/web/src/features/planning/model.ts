// Units already have stable ids. Derive their rows on demand so editing or duplicating
// a unit never requires a second edit to the order of battle.
import { distance, initialBearing, isGraphic, isUnit, newId, tacticalGraphic } from '@talcmap/core';
import type { Board, GraphicItem, LonLat, UnitItem } from '@talcmap/core';

interface Formation {
  id: string;
  name: string;
}
interface Orbat {
  version: 1;
  groups: Formation[];
  parents: Record<string, string>;
}
interface Matrix {
  version: 1;
  tasks: Record<string, Record<string, string>>;
}

/** One row in the order of battle and sync matrix. */
export interface PlanRow extends Formation {
  parent: string;
  depth: number;
  unit?: UnitItem;
}

function dictionary(data: unknown): data is Record<string, unknown> {
  return !!data && typeof data === 'object' && !Array.isArray(data);
}
function strings(data: unknown): data is Record<string, string> {
  return dictionary(data) && Object.values(data).every((v) => typeof v === 'string');
}
function knownOrbat(data: unknown): data is Orbat {
  return (
    dictionary(data) &&
    data.version === 1 &&
    strings(data.parents) &&
    Array.isArray(data.groups) &&
    data.groups.every(
      (g: unknown) =>
        dictionary(g) &&
        typeof g.id === 'string' &&
        g.id.startsWith('group:') &&
        typeof g.name === 'string',
    )
  );
}
function knownMatrix(data: unknown): data is Matrix {
  return (
    dictionary(data) &&
    data.version === 1 &&
    dictionary(data.tasks) &&
    Object.values(data.tasks).every(strings)
  );
}

/** Never overwrite an unfamiliar structure from another version of Talcmap. */
export function orderOfBattle(board: Board): Orbat | null {
  if (board.orbat === undefined || board.orbat === null)
    return { version: 1, groups: [], parents: {} };
  return knownOrbat(board.orbat) ? board.orbat : null;
}

/** Matrix tasks are keyed by row and phase, independent of display order. */
export function matrix(board: Board): Matrix | null {
  if (board.sync === undefined || board.sync === null) return { version: 1, tasks: {} };
  return knownMatrix(board.sync) ? board.sync : null;
}

/** The live rows in tree order. Broken links and cycles in imported files cannot hide units. */
export function planRows(board: Board, title: (sidc: string) => string): PlanRow[] {
  const org = orderOfBattle(board);
  const rows = new Map<string, PlanRow>();
  for (const { id, name } of org?.groups ?? []) rows.set(id, { id, name, depth: 0, parent: '' });
  let n = 0;
  for (const unit of board.items.filter(isUnit)) {
    const id = 'unit:' + unit.id;
    const name =
      [unit.designation, unit.higher].filter(Boolean).join(' · ') || title(unit.sidc) + ' ' + ++n;
    rows.set(id, { id, name, unit, depth: 0, parent: '' });
  }
  const children = new Map<string, PlanRow[]>();
  for (const row of rows.values()) {
    const parent = org?.parents[row.id];
    if (parent && rows.has(parent)) row.parent = parent;
    const siblings = children.get(row.parent) ?? [];
    siblings.push(row);
    children.set(row.parent, siblings);
  }
  const sorted: PlanRow[] = [];
  // Iterative traversal also handles a very deep tree without consuming the call stack.
  const pending = (children.get('') ?? []).reverse();
  while (rows.size) {
    const next = pending.pop() ?? rows.values().next().value!;
    if (!rows.delete(next.id)) continue;
    if (rows.has(next.parent) || next.parent === next.id) next.parent = '';
    sorted.push(next);
    for (const child of (children.get(next.id) ?? []).reverse()) {
      if (!rows.has(child.id)) continue;
      child.depth = next.depth + 1;
      pending.push(child);
    }
  }
  return sorted;
}

/** The parent picker must exclude this row and its whole subtree. */
export function parentsFor(rows: PlanRow[], row: PlanRow): PlanRow[] {
  const start = rows.indexOf(row);
  let end = start + 1;
  while (end < rows.length && rows[end]!.depth > row.depth) end++;
  return [...rows.slice(0, start), ...rows.slice(end)];
}

/** Attach a row to a unit or group. Empty parent means top level. */
export function assign(board: Board, id: string, parent: string): Board {
  const org = orderOfBattle(board);
  const rows = planRows(board, () => '');
  const row = rows.find((r) => r.id === id);
  if (!org || !row || (parent && !parentsFor(rows, row).some((r) => r.id === parent))) return board;
  const parents = { ...org.parents };
  if (parent) parents[id] = parent;
  else delete parents[id];
  return { ...board, orbat: { ...org, parents } };
}

/** Add an off-map formation. */
export function addFormation(board: Board, name: string): Board {
  const org = orderOfBattle(board);
  if (!org || !name.trim()) return board;
  const group = { id: 'group:' + newId('f'), name: name.trim() };
  return { ...board, orbat: { ...org, groups: [...org.groups, group] } };
}

/** Rename a formation, preserving other fields an imported board might carry. */
export function renameFormation(board: Board, id: string, name: string): Board {
  const org = orderOfBattle(board);
  if (!org) return board;
  return {
    ...board,
    orbat: { ...org, groups: org.groups.map((g) => (g.id === id ? { ...g, name } : g)) },
  };
}

/** Promote the formation's children and remove only the formation and its matrix row. */
export function removeFormation(board: Board, id: string): Board {
  const org = orderOfBattle(board);
  const sync = matrix(board);
  if (!org || !sync || !org.groups.some((g) => g.id === id)) return board;
  const parents = { ...org.parents };
  for (const [key, parent] of Object.entries(parents)) {
    if (parent !== id) continue;
    if (parents[id]) parents[key] = parents[id];
    else delete parents[key];
  }
  delete parents[id];
  const tasks = { ...sync.tasks };
  delete tasks[id];
  return {
    ...board,
    orbat: { ...org, parents, groups: org.groups.filter((g) => g.id !== id) },
    ...(board.sync !== undefined ? { sync: { ...sync, tasks } } : {}),
  };
}

/** Write one task. A blank cell removes the task. */
export function setTask(board: Board, id: string, phase: string, text: string): Board {
  const sync = matrix(board);
  if (!sync) return board;
  const cells = { ...sync.tasks[id], [phase]: text };
  if (!text) delete cells[phase];
  return { ...board, sync: { ...sync, tasks: { ...sync.tasks, [id]: cells } } };
}

/** A phase ID can be any string, including an inherited property such as constructor. */
export function taskText(sync: Matrix, row: string, phase: string): string {
  const cells = sync.tasks[row];
  return cells && Object.hasOwn(cells, phase) ? cells[phase]! : '';
}

/** Cleanup is explicit so deleting a phase by mistake can still be undone without data loss. */
export function obsoleteTasks(board: Board, rows: PlanRow[]): { count: number; clean: Board } {
  const sync = matrix(board);
  if (!sync || !orderOfBattle(board)) return { count: 0, clean: board };
  const rowIds = new Set(rows.map((r) => r.id));
  const phaseIds = new Set(board.phases.map((p) => p.id));
  let count = 0;
  const tasks = { ...sync.tasks };
  for (const [id, cells] of Object.entries(sync.tasks)) {
    const keep = Object.entries(cells).filter(([phase]) => rowIds.has(id) && phaseIds.has(phase));
    if (keep.length === Object.keys(cells).length) continue;
    count += Object.keys(cells).length - keep.length;
    if (keep.length) tasks[id] = Object.fromEntries(keep);
    else delete tasks[id];
  }
  return { count, clean: count ? { ...board, sync: { ...sync, tasks } } : board };
}

/** ISO UTC date truncated to minutes, suitable for a UTC-labelled datetime-local input. */
export function utcMinute(hHour: string | undefined, offset = 0): string {
  if (!hHour) return '';
  const time = new Date(Date.parse(hHour) + offset * 60000);
  return Number.isFinite(time.valueOf()) ? time.toISOString().slice(0, 16) : '';
}

/** Show the date as well as the time when a phase crosses midnight. */
export function phaseTime(hHour: string | undefined, offset: number | undefined): string {
  if (offset === undefined) return 'Unscheduled';
  const instant = utcMinute(hHour, offset);
  if (!instant) return offset === 0 ? 'H' : `H${offset > 0 ? '+' : ''}${offset} min`;
  return instant.replace('T', ' ') + 'Z';
}

/** Open paths only. Specialist graphics like rings have control points that are not a route. */
export function routeLines(board: Board): GraphicItem[] {
  return board.items.filter(isGraphic).filter((g) => {
    const rule = tacticalGraphic(g.type)?.rule;
    return (
      g.pts.length > 1 && (rule === 'line' || rule === 'axis' || (!rule && g.type !== 'objective'))
    );
  });
}

/** Each waypoint shows the leg just completed, and the elapsed time since the start. */
export function routeCard(points: LonLat[], speed: number) {
  if (!Number.isFinite(speed) || speed < 0.1) return [];
  let total = 0;
  return points.map((at, index) => {
    const prev = points[index - 1];
    const metres = prev ? distance(prev, at) : 0;
    total += metres;
    return {
      at,
      metres,
      total,
      bearing: prev && metres > 0 ? initialBearing(prev, at) : null,
      minutes: (total * 0.06) / speed,
    };
  });
}
