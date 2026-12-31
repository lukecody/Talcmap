// One version number for the whole product. It lives in the root package.json; this script copies
// it to the places that need their own copy, or checks that they agree.
//
//   node scripts/version.mjs                 check every copy matches the root (CI runs this)
//   node scripts/version.mjs --tag v0.3.0    also check a release tag matches
//   node scripts/version.mjs 0.3.0           set a new version everywhere
//
// Derived without a copy: the web app reads the root package.json when it builds (__APP_VERSION__)
// and the desktop bundle reads it through "version" in apps/desktop/src-tauri/tauri.conf.json.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path) => readFileSync(at(path), 'utf8');
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

const WORKSPACES = ['packages/core', 'apps/web', 'apps/desktop'];
const CARGO = 'apps/desktop/src-tauri/Cargo.toml';
const CARGO_LOCK = 'apps/desktop/src-tauri/Cargo.lock';
const CRATE = 'talcmap';

const args = process.argv.slice(2);
const tagAt = args.indexOf('--tag');
const tag = tagAt >= 0 ? args[tagAt + 1] : undefined;
const next = args.find((a, i) => !a.startsWith('--') && (tagAt < 0 || i !== tagAt + 1));

/** Every copy of the version: where it is, what it says, and how to rewrite it. */
function copies() {
  const out = [];
  const json = (path, pick, put) => {
    if (!existsSync(at(path))) return;
    const data = JSON.parse(read(path));
    for (const [label, value] of pick(data)) {
      out.push({
        where: `${path} ${label}`,
        value,
        write(version) {
          const fresh = JSON.parse(read(path));
          put(fresh, label, version);
          writeFileSync(at(path), JSON.stringify(fresh, null, 2) + '\n');
        },
      });
    }
  };
  json(
    'package.json',
    (d) => [['version', d.version]],
    (d, _l, v) => (d.version = v),
  );
  for (const dir of WORKSPACES) {
    json(
      `${dir}/package.json`,
      (d) => [
        ['version', d.version],
        ...Object.keys(d.dependencies ?? {})
          .filter((name) => name.startsWith('@talcmap/'))
          .map((name) => [`dependencies.${name}`, d.dependencies[name]]),
      ],
      (d, label, v) => {
        if (label === 'version') d.version = v;
        else d.dependencies[label.slice('dependencies.'.length)] = v;
      },
    );
  }
  json(
    'package-lock.json',
    (d) => [
      ['version', d.version],
      ['packages[""].version', d.packages[''].version],
      ...WORKSPACES.filter((dir) => d.packages[dir]).flatMap((dir) => [
        [`packages["${dir}"].version`, d.packages[dir].version],
        ...Object.keys(d.packages[dir].dependencies ?? {})
          .filter((name) => name.startsWith('@talcmap/'))
          .map((name) => [
            `packages["${dir}"].dependencies.${name}`,
            d.packages[dir].dependencies[name],
          ]),
      ]),
    ],
    (d, label, v) => {
      if (label === 'version') d.version = v;
      else if (label === 'packages[""].version') d.packages[''].version = v;
      else {
        const m = /^packages\["(.+?)"\]\.(version|dependencies\.(.+))$/.exec(label);
        if (m[2] === 'version') d.packages[m[1]].version = v;
        else d.packages[m[1]].dependencies[m[3]] = v;
      }
    },
  );
  // Cargo.toml: the first `version = "..."` under [package]. Cargo.lock: the crate's own entry.
  const text = (path, pattern, label) => {
    if (!existsSync(at(path))) return;
    const m = pattern.exec(read(path));
    if (!m) throw new Error(`${path}: could not find the version`);
    out.push({
      where: `${path} ${label}`,
      value: m[2],
      write(version) {
        writeFileSync(at(path), read(path).replace(pattern, `$1${version}$3`));
      },
    });
  };
  text(CARGO, /(\[package\][^[]*?\nversion = ")([^"]+)(")/, '[package] version');
  text(
    CARGO_LOCK,
    new RegExp(`(\\[\\[package\\]\\]\\nname = "${CRATE}"\\nversion = ")([^"]+)(")`),
    `${CRATE} version`,
  );
  return out;
}

if (next) {
  if (!SEMVER.test(next)) {
    console.error(`Not a version: ${next} (expected something like 0.3.0)`);
    process.exit(1);
  }
  for (const copy of copies()) copy.write(next);
  console.log(`Version set to ${next} in ${copies().length} places. Tag the release v${next}.`);
} else {
  const all = copies();
  const want = all[0].value;
  const bad = all.filter((c) => c.value !== want);
  if (tag !== undefined && tag !== `v${want}`)
    bad.push({ where: `the tag ${tag}`, value: String(tag).replace(/^v/, '') });
  if (bad.length) {
    console.error(`The version is ${want} in package.json, but:`);
    for (const c of bad) console.error(`  ${c.where} says ${c.value}`);
    console.error('Run: npm run version:set -- <version>');
    process.exit(1);
  }
  console.log(`Version ${want} everywhere (${all.length} places).`);
}
