import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.js';
import { checkBoard, isValidSidc, isUnit, parseBoard, serialiseBoard } from '../src/index.js';

const doc = readFileSync(new URL('../../../docs/ARCHITECTURE.md', import.meta.url), 'utf8');

describe('docs/ARCHITECTURE.md stays true', () => {
  it('its annotated example board is a valid, tidy board that round-trips', () => {
    const block = /```jsonc\n([\s\S]*?)```/.exec(doc)?.[1];
    expect(block).toBeDefined();
    const json = block!.replace(/\s\/\/.*$/gm, '');
    const raw = JSON.parse(json) as unknown;
    const board = parseBoard(raw);
    expect(board).toEqual(raw);
    expect(JSON.parse(serialiseBoard(board))).toEqual(raw);
    expect(checkBoard(board)).toEqual([]);
    expect(board.items.map((i) => i.kind)).toEqual(['unit', 'graphic', 'ink', 'label']);
    for (const unit of board.items.filter(isUnit)) expect(isValidSidc(unit.sidc)).toBe(true);
  });

  it('only names functions and constants that the package really exports', () => {
    // Every `name(` or `NAME` in code spans within the API section must be an export.
    const api = doc.slice(doc.indexOf('## 7.'), doc.indexOf('## 8.'));
    const names = new Set<string>();
    for (const span of api.match(/`[^`\n]+`/g) ?? []) {
      const m = /^`([A-Za-z_][A-Za-z0-9_]*)(\(.*)?`$/.exec(span);
      if (m && (m[2] !== undefined || /^[A-Z][A-Z0-9_]+$/.test(m[1]!))) names.add(m[1]!);
    }
    expect(names.size).toBeGreaterThan(60);
    const missing = [...names].filter((name) => !(name in core));
    expect(missing).toEqual([]);
  });

  it('lists every function the package exports', () => {
    const api = doc.slice(doc.indexOf('## 7.'), doc.indexOf('## 8.'));
    const undocumented = Object.entries(core)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name)
      .filter((name) => !new RegExp(`\\b${name}\\b`).test(api));
    expect(undocumented).toEqual([]);
  });
});
