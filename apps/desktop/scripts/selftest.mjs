// Runs the built desktop app's self-test: starts it with no window showing, waits for it to
// check itself and exit, and prints the result. See src-tauri/src/selftest.rs for what the app
// does, and apps/web/src/features/desktop/selftest.ts for the checks.
//
//   node apps/desktop/scripts/selftest.mjs                 the newest build under src-tauri/target
//   node apps/desktop/scripts/selftest.mjs <app or exe>    that one
//   ... --arch x86_64                                      macOS: run the Intel half (needs Rosetta)
//   ... --open <file.talc>                                 also open that file with the app, the
//                                                          way Finder or Explorer would
//
// On macOS the app is opened hidden and in the background (`open -g -j`): nothing comes to the
// front and nothing is left running. Exit code 0 when every check passed.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = fileURLToPath(new URL('../src-tauri/target', import.meta.url));
const args = process.argv.slice(2);
const archAt = args.indexOf('--arch');
const arch = archAt >= 0 ? args[archAt + 1] : null;
const openAt = args.indexOf('--open');
const file = openAt >= 0 ? args[openAt + 1] : null;
const given = args.find(
  (arg, i) =>
    !arg.startsWith('--') && (archAt < 0 || i !== archAt + 1) && (openAt < 0 || i !== openAt + 1),
);

/** The built apps under target/, newest first. */
function builds() {
  if (!existsSync(target)) return [];
  const found = [];
  for (const triple of ['', ...readdirSync(target)]) {
    for (const profile of ['release', 'debug']) {
      const dir = join(target, triple, profile);
      const candidates =
        process.platform === 'darwin'
          ? [join(dir, 'bundle/macos/Talcmap.app')]
          : [join(dir, 'talcmap.exe'), join(dir, 'Talcmap.exe'), join(dir, 'talcmap')];
      for (const path of candidates) {
        if (existsSync(path)) found.push({ path, at: statSync(path).mtimeMs });
      }
    }
  }
  return found.sort((a, b) => b.at - a.at).map((build) => build.path);
}

const app = given ?? builds()[0];
if (!app || !existsSync(app)) {
  console.error('No built app found. Build one first: npm run desktop:build -w @talcmap/desktop');
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), 'talcmap-selftest-'));
const out = join(dir, 'report.json');
const flags = [`--self-test=${out}`, ...(file ? [`--self-test-expect=${basename(file)}`] : [])];
const run =
  process.platform === 'darwin' && app.endsWith('.app')
    ? // -g: do not bring it to the front. -j: hidden. -n: a fresh copy, even if Talcmap is open.
      // -W: wait for it to exit.
      // A file named before --args reaches the app as an "open document" event, as from Finder.
      [
        'open',
        [
          '-g',
          '-j',
          '-n',
          '-W',
          ...(arch ? ['--arch', arch] : []),
          '-a',
          app,
          ...(file ? [file] : []),
          '--args',
          ...flags,
        ],
      ]
    : // Elsewhere the file is an argument, which is how Explorer passes it.
      [app, [...flags, ...(file ? [file] : [])]];

console.log(`Self-test of ${app}${arch ? ` (${arch})` : ''}`);
const result = spawnSync(run[0], run[1], { stdio: 'inherit', timeout: 120_000 });

let report = null;
try {
  report = JSON.parse(readFileSync(out, 'utf8'));
} catch {
  // The app never wrote a report.
}
rmSync(dir, { recursive: true, force: true });

if (!report) {
  console.error(
    `The app did not report (${result.error ? result.error.message : `exit ${result.status}`}).`,
  );
  process.exit(2);
}
for (const check of report.checks ?? []) {
  console.log(
    `  ${check.ok ? 'ok  ' : 'FAIL'}  ${check.name}${check.detail ? ` (${check.detail})` : ''}`,
  );
}
for (const problem of report.problems ?? []) console.log(`  page: ${problem}`);
for (const note of report.notes ?? []) console.log(`  expected: ${note}`);
if (report.error)
  console.log(
    `  ${report.error}\n  ${JSON.stringify(report.page ?? {})}\n  trail: ${(report.trail ?? []).join(' > ')}`,
  );
const shell = report.shell ?? {};
console.log(
  `${report.ok ? 'Passed' : 'Failed'}: ${report.passed ?? 0} of ${(report.checks ?? []).length} checks. ` +
    `Talcmap ${shell.version} on ${shell.os} ${shell.arch}, page at ${report.page?.origin}.`,
);
process.exit(report.ok ? 0 : 1);
