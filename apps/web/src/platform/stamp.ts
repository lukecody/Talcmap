// A fingerprint of a file's contents, to notice later that the file changed on disk: its length
// and a 32-bit FNV-1a hash, both in hex (`7-8ba96e47`). The desktop shell computes the same thing
// in Rust (apps/desktop/src-tauri/src/files.rs); the two must agree, and tests on both sides
// check the same values. It is for spotting changes, not for security.

/** The stamp of some bytes. */
export function stampOf(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i]!;
    hash = Math.imul(hash, 0x01000193);
  }
  return `${bytes.length.toString(16)}-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
