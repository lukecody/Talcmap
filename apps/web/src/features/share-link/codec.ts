// The share link codec: a whole board packed into a URL fragment, `#board=z<base64url of
// deflate-raw JSON>` (or `j<base64url of JSON>` where the browser cannot compress). The same
// scheme as the prototype, so its links still open.

import type { Board } from '@talcmap/core';
import { safeParseBoard, serialiseBoard } from '@talcmap/core';

/** Bytes to base64url with no padding. */
export function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Base64url back to bytes. Throws on text that is not base64url. */
export function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function pipe(
  bytes: Uint8Array,
  through: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Packs a board into the text that goes after `#board=`. */
export async function encodeBoard(board: Board): Promise<string> {
  const raw = new TextEncoder().encode(serialiseBoard(board));
  if (typeof CompressionStream === 'function') {
    return 'z' + toBase64Url(await pipe(raw, new CompressionStream('deflate-raw')));
  }
  return 'j' + toBase64Url(raw);
}

/**
 * Reads a board out of a URL fragment such as `#board=z...`. Null when the fragment is not a
 * board link or does not hold a board. Boards from the prototype (format 1) are migrated.
 */
export async function decodeBoard(fragment: string): Promise<Board | null> {
  const match = /^#?board=([zj])([\w-]+)$/.exec(fragment);
  if (!match) return null;
  try {
    let bytes = fromBase64Url(match[2]!);
    if (match[1] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    const parsed = safeParseBoard(JSON.parse(new TextDecoder().decode(bytes)));
    return parsed.ok ? parsed.board : null;
  } catch {
    return null;
  }
}

/** The whole link for a board: the app's address plus the fragment. */
export async function boardLink(appUrl: string, board: Board): Promise<string> {
  return `${appUrl.split('#')[0]}#board=${await encodeBoard(board)}`;
}
