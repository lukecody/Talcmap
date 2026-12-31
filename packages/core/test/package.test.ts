import { describe, expect, it } from 'vitest';
// Imported by package name on purpose: this goes through the "exports" map in package.json, the
// way apps/web and other workspaces will, and resolves to the TypeScript source via the
// "@talcmap/source" condition.
import * as byName from '@talcmap/core';
import * as byPath from '../src/index.js';

describe('the package entry point', () => {
  it('resolves by name to the same module as the source', () => {
    expect(Object.keys(byName).sort()).toEqual(Object.keys(byPath).sort());
    expect(byName.parseBoard).toBe(byPath.parseBoard);
  });

  it('has no default export and exports the main entry points', () => {
    expect('default' in byPath).toBe(false);
    for (const name of [
      'parseBoard',
      'serialiseBoard',
      'createBoard',
      'seedBoard',
      'addUnit',
      'deletePhase',
      'createHistory',
      'distance',
      'mercatorProject',
      'spline',
      'trainingAreaTerrain',
      'trainingAreaGridRef',
      'renderSymbol',
      'descriptorToSidc',
      'explainUnit',
      'parseUnitDescription',
      'boardToGeoJSON',
      'registerGraphicType',
    ]) {
      expect(typeof (byPath as Record<string, unknown>)[name], name).toBe('function');
    }
  });
});
