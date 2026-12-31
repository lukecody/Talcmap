// Read shared product metadata without embedding a personal repository in source.
import { readFileSync } from 'node:fs';

const root = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

/** The product version, for example `0.2.0`. */
export const version = String(root.version);

/** The GitHub repository as `owner/name`. */
export const repository = process.env.GITHUB_REPOSITORY ?? '';

if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version))
  throw new Error(`package.json "version" is not a semver version: ${version}`);
if (repository && !/^[\w.-]+\/[\w.-]+$/.test(repository))
  throw new Error('GITHUB_REPOSITORY must be owner/name');
