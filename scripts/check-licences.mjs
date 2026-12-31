// Checks that every installed package carries a licence the project allows.
// Run with: npm run licences
//
// Policy: MIT, BSD, Apache-2.0 and ISC only. Nothing copyleft (GPL, AGPL, LGPL, MPL...) and nothing
// proprietary. BlueOak-1.0.0 is also let through: it is a permissive licence in the same spirit,
// used by a few small packages that ESLint depends on (development tools only, never shipped).
// Anything else fails the check, so adding a licence to this list is a deliberate decision.

import { readFileSync } from 'node:fs';

const ALLOWED = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
]);

/** True when an SPDX expression can be satisfied using allowed licences only. */
function allowed(expression) {
  const text = String(expression).replace(/[()]/g, ' ').trim();
  // "A OR B" is fine if either is allowed; "A AND B" needs both.
  return text
    .split(/\s+OR\s+/i)
    .some((option) => option.split(/\s+AND\s+/i).every((id) => ALLOWED.has(id.trim())));
}

const bad = [];
const counts = new Map();
let total = 0;

for (const prefix of ['']) {
  const lock = JSON.parse(
    readFileSync(new URL(`../${prefix}package-lock.json`, import.meta.url), 'utf8'),
  );
  for (const [path, entry] of Object.entries(lock.packages)) {
    // Skip the root, the workspace packages themselves and their links.
    if (!path.includes('node_modules/') || entry.link) continue;
    let licence = entry.license;
    if (!licence) {
      try {
        const pkg = JSON.parse(
          readFileSync(new URL(`../${prefix}${path}/package.json`, import.meta.url), 'utf8'),
        );
        licence = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type;
      } catch {
        // Not installed on this platform (an optional dependency): the lock file is all we have.
      }
    }
    total++;
    counts.set(licence ?? 'UNKNOWN', (counts.get(licence ?? 'UNKNOWN') ?? 0) + 1);
    if (!licence || !allowed(licence))
      bad.push(`${path.replace(/^.*node_modules\//, '')}: ${licence ?? 'no licence found'}`);
  }
}
for (const [licence, n] of [...counts].sort((a, b) => b[1] - a[1]))
  console.log(`${String(n).padStart(4)}  ${licence}`);
if (bad.length) {
  console.error(`\n${bad.length} of ${total} packages have a licence the project does not allow:`);
  for (const line of bad) console.error(`  ${line}`);
  process.exit(1);
}
console.log(`\nAll ${total} packages are permissively licensed.`);
