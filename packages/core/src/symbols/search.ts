// Finds symbols in the table by what people call them: the standards' names, the MIL-STD-2525
// aliases, and the glossary's titles and keywords ("recce", "field hospital", "bridge layer").

import { BLANK_SIDC, setSidcSymbol } from './edit.js';
import type { GlossaryEntry } from './glossary.js';
import type { SymbolEntity, SymbolStandard, SymbolTable } from './table.js';
import { entityFullName, inStandard, isDrawn, rowName } from './table.js';

/** One search result: a symbol that can be put on the map. */
export interface SymbolHit {
  /** Symbol set digits. */
  set: string;
  /** Entity digits. */
  entity: string;
  /** First modifier (`00` unless the hit is a recipe). */
  m1: string;
  /** Second modifier (`00` unless the hit is a recipe). */
  m2: string;
  /** What to call it: the glossary's title, or the table's name. Capitalised. */
  title: string;
  /** The standard's full name: `Fires - Mortar`. */
  name: string;
  /** What it is and does, when the glossary knows. */
  does: string;
  /** How well it matched. Higher is better. */
  score: number;
}

/** Options for {@link searchSymbols}. */
export interface SymbolSearchOptions {
  /** Whose names to show, and which drawings must exist. Defaults to `APP6`. */
  standard?: SymbolStandard;
  /** Most results to return. Defaults to 30. */
  limit?: number;
  /** Search only these symbol sets. */
  sets?: readonly string[];
}

const SPELLING: [RegExp, string][] = [
  [/\banti[- ]/g, 'anti'],
  [/\barmor(?!u)/g, 'armour'],
  [/mechaniz/g, 'mechanis'],
  [/motoriz/g, 'motoris'],
  [/organiz/g, 'organis'],
  [/defense/g, 'defence'],
  [/\bcenter/g, 'centre'],
  [/\btheater/g, 'theatre'],
  [/\bharbor/g, 'harbour'],
  [/\blabor\b/g, 'labour'],
  [/self[- ]propelled/g, 'selfpropelled'],
];

const SYNONYMS: Record<string, string> = {
  recce: 'reconnaissance',
  recon: 'reconnaissance',
  helo: 'helicopter',
  heli: 'helicopter',
  helicopters: 'helicopter',
  hospitals: 'hospital',
  mortars: 'mortar',
  tanks: 'tank',
  sp: 'selfpropelled',
};

/** Lower case, British spelling, punctuation out: the form names and queries are compared in. */
export function normaliseSearchText(text: string): string {
  let out = String(text).toLowerCase();
  for (const [pattern, to] of SPELLING) out = out.replace(pattern, to);
  return out
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Candidate {
  set: string;
  entity: string;
  m1: string;
  m2: string;
  row: SymbolEntity;
  gloss: GlossaryEntry | undefined;
  title: string;
  titleWords: string[];
  phrases: string[];
  keywordWords: Set<string>;
  nameText: string;
  nameWords: string[];
  aliasWords: string[];
  pathWords: string[];
  bonus: number;
}

const SET_BONUS: Record<string, number> = { '10': 12, '15': 8, '01': 6, '20': 5, '25': 4, '30': 3, '11': 2, '27': 2 }; // prettier-ignore

const indexes = new WeakMap<SymbolTable, Candidate[]>();

function words(text: string): string[] {
  return normaliseSearchText(text).split(' ').filter(Boolean);
}

function index(table: SymbolTable): Candidate[] {
  let list = indexes.get(table);
  if (list) return list;
  list = [];
  const make = (row: SymbolEntity, gloss: GlossaryEntry | undefined): Candidate => {
    const keywords = gloss?.keywords ?? [];
    return {
      set: row.set,
      entity: row.code,
      m1: gloss?.m1 ?? '00',
      m2: gloss?.m2 ?? '00',
      row,
      gloss,
      title: normaliseSearchText(gloss?.title ?? ''),
      titleWords: words(gloss?.title ?? ''),
      phrases: keywords.map(normaliseSearchText).filter(Boolean),
      keywordWords: new Set(keywords.flatMap(words)),
      nameText: normaliseSearchText(row.name),
      nameWords: words(row.name),
      aliasWords: words(`${row.us} ${row.nameE}`),
      pathWords: words(row.path.slice(0, -1).join(' ')),
      bonus: (SET_BONUS[row.set] ?? 0) + (gloss ? 15 : 0) + (row.level === 1 ? 4 : 0),
    };
  };
  for (const set of table.sets) {
    for (const row of set.entities) {
      if (row.code === '000000') continue;
      list.push(make(row, table.glossary(row.set, row.code)));
    }
  }
  for (const entry of table.glossaryEntries) {
    if (!entry.m1 && !entry.m2) continue;
    const row = table.entity(entry.set, entry.entity);
    if (row) list.push(make(row, entry));
  }
  indexes.set(table, list);
  return list;
}

function wordScore(token: string, c: Candidate): number {
  const prefix = (list: Iterable<string>): boolean => {
    if (token.length < 3) return false;
    for (const word of list) if (word.startsWith(token)) return true;
    return false;
  };
  if (c.titleWords.includes(token)) return 40;
  if (c.nameWords.includes(token)) return 30;
  if (c.keywordWords.has(token)) return 30;
  if (c.aliasWords.includes(token)) return 25;
  if (prefix(c.titleWords)) return 25;
  if (prefix(c.nameWords) || prefix(c.keywordWords)) return 18;
  if (prefix(c.aliasWords)) return 15;
  if (c.pathWords.includes(token)) return 10;
  if (prefix(c.pathWords)) return 6;
  return 0;
}

/**
 * Searches the table. Every word of the query must match something about a symbol (its title,
 * its names in either standard, a keyword, or the group it sits in). Exact matches on a title or
 * keyword come first, then land units, then the rest. Symbols that cannot be drawn are left out.
 */
export function searchSymbols(
  table: SymbolTable,
  query: string,
  options: SymbolSearchOptions = {},
): SymbolHit[] {
  const standard = options.standard ?? 'APP6';
  const phrase = normaliseSearchText(query);
  if (!phrase) return [];
  const tokens = phrase.split(' ').map((token) => SYNONYMS[token] ?? token);
  const alt = tokens.join(' ');
  const scored: { c: Candidate; score: number }[] = [];
  for (const c of index(table)) {
    if (options.sets && !options.sets.includes(c.set)) continue;
    if (!isDrawn(c.row, standard) || !inStandard(c.row, standard)) continue;
    let score = 0;
    if (c.title && (c.title === phrase || c.title === alt)) score = 1000;
    else if (c.phrases.includes(phrase) || c.phrases.includes(alt)) score = 900;
    else if (
      !c.m1.replace('00', '') &&
      !c.m2.replace('00', '') &&
      (c.nameText === phrase || c.nameText === alt)
    ) {
      score = 800 - c.row.level * 20;
    } else {
      for (const token of tokens) {
        const s = wordScore(token, c);
        if (!s) {
          score = 0;
          break;
        }
        score += s;
      }
      if (score) score -= Math.min(6, c.nameWords.length + c.titleWords.length);
    }
    if (score > 0) scored.push({ c, score: score + c.bonus });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score || a.c.set.localeCompare(b.c.set) || a.c.entity.localeCompare(b.c.entity),
  );
  return scored.slice(0, options.limit ?? 30).map(({ c, score }) => ({
    set: c.set,
    entity: c.entity,
    m1: c.m1,
    m2: c.m2,
    title: capital(c.gloss?.title ?? rowName(c.row, standard)),
    name: entityFullName(c.row),
    does: c.gloss?.does ?? '',
    score,
  }));
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The code for a search hit, keeping the side, status and marks of `base` where they fit. */
export function hitSidc(
  hit: Pick<SymbolHit, 'set' | 'entity' | 'm1' | 'm2'>,
  base?: string,
): string {
  return setSidcSymbol(base ?? BLANK_SIDC, hit);
}

/** The symbols the glossary describes in a symbol set: a short list of the ones used most. */
export function commonSymbols(
  table: SymbolTable,
  set: string,
  standard: SymbolStandard = 'APP6',
): SymbolHit[] {
  const out: SymbolHit[] = [];
  for (const entry of table.glossaryEntries) {
    if (entry.set !== set) continue;
    const row = table.entity(entry.set, entry.entity);
    if (!row || !isDrawn(row, standard) || !inStandard(row, standard)) continue;
    out.push({
      set,
      entity: entry.entity,
      m1: entry.m1 ?? '00',
      m2: entry.m2 ?? '00',
      title: capital(entry.title),
      name: entityFullName(row),
      does: entry.does,
      score: 0,
    });
  }
  return out;
}
