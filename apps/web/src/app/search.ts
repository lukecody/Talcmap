// Search sources. The search box asks every registered source and shows the first few answers:
// grid references, places from the basemap, items on the board, symbol descriptions.

import type { ComponentChildren } from 'preact';

/** One answer to a search. */
export interface SearchResult {
  /** First line. */
  label: string;
  /** Second line. */
  detail: string;
  /** Icon name, used when `lead` is absent. */
  icon?: string;
  /** Something to show in place of the icon (a unit symbol). */
  lead?: ComponentChildren;
  /** What choosing it does. */
  run(): void;
}

/** Something that can answer searches. */
export interface SearchSource {
  /** Unique id. */
  id: string;
  /** Position of its answers in the list, low first. */
  order: number;
  /** Answers for a query (already trimmed, never empty). */
  search(query: string): SearchResult[] | Promise<SearchResult[]>;
}

const sources = new Map<string, SearchSource>();

/** Adds a search source, or replaces the one with the same id. */
export function registerSearchSource(source: SearchSource): void {
  sources.set(source.id, source);
}

/** Every search source, in order. */
export function searchSources(): SearchSource[] {
  return [...sources.values()].sort((a, b) => a.order - b.order);
}

/** Asks every source and returns the first `limit` answers, in source order. */
export async function runSearch(query: string, limit = 8): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const lists = await Promise.all(
    searchSources().map(async (source) => {
      try {
        return await source.search(q);
      } catch (error) {
        console.error(`Search source ${source.id} failed`, error);
        return [];
      }
    }),
  );
  return lists.flat().slice(0, limit);
}
