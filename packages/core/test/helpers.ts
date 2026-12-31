import { readFileSync } from 'node:fs';
import type { Board, GraphicItem, InkItem, LabelItem, UnitItem } from '../src/index.js';
import { findItem, isGraphic, isInk, isLabel, isUnit } from '../src/index.js';

/** Reads a JSON fixture from test/fixtures. */
export function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
}

/** Reads a fixture as raw text. */
export function fixtureText(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
}

/** A deep copy, to prove a function did not change its input. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Fixed options so migrated and created boards are the same on every run. */
export const FIXED = { id: 'b-test', now: '2026-01-02T03:04:05.000Z' } as const;

export function unit(board: Board, id: string): UnitItem {
  const item = findItem(board, id);
  if (!item || !isUnit(item)) throw new Error(`no unit ${id}`);
  return item;
}

export function graphic(board: Board, id: string): GraphicItem {
  const item = findItem(board, id);
  if (!item || !isGraphic(item)) throw new Error(`no graphic ${id}`);
  return item;
}

export function ink(board: Board, id: string): InkItem {
  const item = findItem(board, id);
  if (!item || !isInk(item)) throw new Error(`no ink ${id}`);
  return item;
}

export function label(board: Board, id: string): LabelItem {
  const item = findItem(board, id);
  if (!item || !isLabel(item)) throw new Error(`no label ${id}`);
  return item;
}
