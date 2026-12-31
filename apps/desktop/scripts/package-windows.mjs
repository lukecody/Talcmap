// Stage the x64 NSIS build and a no-install test kit. Extract the installer to
// ensure we ship the same executable in both, even after an interrupted build.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = join(root, 'apps/desktop/src-tauri/target/x86_64-pc-windows-msvc/release');
const installer = join(build, 'bundle/nsis', `Talcmap_${version}_x64-setup.exe`);
const exe = readFileSync(join(build, 'talcmap.exe'));
const pe = exe.readUInt32LE(0x3c);
if (
  exe.toString('ascii', 0, 2) !== 'MZ' ||
  exe.readUInt32LE(pe) !== 0x4550 ||
  exe.readUInt16LE(pe + 4) !== 0x8664 ||
  exe.readUInt16LE(pe + 24) !== 0x20b ||
  exe.readUInt16LE(pe + 24 + 68) !== 2
) {
  throw new Error('Expected a Windows x64 GUI executable.');
}
const seven = process.env.SEVEN_ZIP || (process.platform === 'win32' ? '7z' : '7zz');
const stage = mkdtempSync(join(tmpdir(), 'talcmap-kit-'));
const dest = join(root, 'dist');
const name = `Talcmap-${version}-Windows-x64`;
const setup = name + '-setup.exe';
const kit = name + '-test.zip';
const offline = name + '-offline-setup.exe';
const extra = process.argv[2] ? resolve(process.argv[2]) : null;
try {
  const run = (...args) => execFileSync(seven, args, { cwd: stage, stdio: 'inherit' });
  run('t', installer);
  run('e', installer, '-y', '-ssc-', 'talcmap.exe');
  // Tauri patches this single marker during bundling, then restores the original.
  const marker = '__TAURI_BUNDLE_TYPE_VAR_UNK';
  const offset = exe.indexOf(marker);
  if (offset >= 0) exe.write('__TAURI_BUNDLE_TYPE_VAR_NSS', offset, 'ascii');
  if (!readFileSync(join(stage, 'talcmap.exe')).equals(exe))
    throw new Error('Installer payload differs from the release executable.');
  copyFileSync(
    join(root, 'packages/core/test/fixtures/recce-patrol.v1.talc'),
    join(stage, 'recce-patrol.talc'),
  );
  copyFileSync(join(root, 'LICENSE'), join(stage, 'LICENSE.txt'));
  const cmd = readFileSync(join(root, 'apps/desktop/scripts/test-windows.cmd'), 'utf8');
  writeFileSync(join(stage, 'test-windows.cmd'), cmd.replace(/\r?\n/g, '\r\n'));
  run('a', '-tzip', kit, 'talcmap.exe', 'test-windows.cmd', 'recce-patrol.talc', 'LICENSE.txt');
  run('t', kit);
  mkdirSync(dest, { recursive: true });
  copyFileSync(installer, join(dest, setup));
  copyFileSync(join(stage, kit), join(dest, kit));
  if (extra) {
    // Verify the complete archive and the actual app and runtime it contains.
    run('t', extra);
    rmSync(join(stage, 'talcmap.exe'));
    run(
      'e',
      extra,
      '-y',
      '-ssc-',
      '-r',
      'talcmap.exe',
      'MicrosoftEdgeWebView2RuntimeInstaller.exe',
    );
    if (!readFileSync(join(stage, 'talcmap.exe')).equals(exe))
      throw new Error('Offline installer contains a different application.');
    const runtime = join(stage, 'MicrosoftEdgeWebView2RuntimeInstaller.exe');
    if (statSync(runtime).size < 50_000_000)
      throw new Error('Expected the complete WebView2 installer.');
    copyFileSync(extra, join(dest, offline));
  }
  const sums = [setup, kit, ...(extra ? [offline] : [])].map((file) => {
    const hash = createHash('sha256')
      .update(readFileSync(join(dest, file)))
      .digest('hex');
    return hash + '  ' + file + '\n';
  });
  writeFileSync(join(dest, name + '.sha256'), sums.join(''));
  console.log(sums.join(''));
} finally {
  rmSync(stage, { recursive: true, force: true });
}
