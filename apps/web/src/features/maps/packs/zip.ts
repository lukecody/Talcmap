// The container a pack travels in: a zip archive with every file stored, not compressed (tiles
// are compressed already). Written and read here as Blob slices, so a pack of hundreds of
// megabytes is never held in memory; any unzip tool can open the result, and the .pmtiles files
// inside work in other software as they are.

import { inflateSync } from 'fflate';

/** One file for the archive. */
export interface ZipInput {
  /** Name inside the archive. */
  name: string;
  /** The contents. */
  data: Blob;
}

/** One file found in an archive. */
export interface ZipEntry {
  /** Name inside the archive. */
  name: string;
  /** Uncompressed size. */
  size: number;
  /** The contents, read only when asked for. */
  blob(): Promise<Blob>;
}

/** Largest archive or member the plain zip format can describe. */
export const ZIP_LIMIT = 0xffff_fffe;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** Feeds bytes into a running CRC-32. Start with 0xffffffff and finish with `^ 0xffffffff`. */
export function crc32Update(crc: number, bytes: Uint8Array): number {
  let c = crc;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return c;
}

/** CRC-32 of a Blob, read in pieces. */
export async function crc32(blob: Blob): Promise<number> {
  let crc = 0xffffffff;
  const step = 4 * 1024 * 1024;
  for (let at = 0; at < blob.size; at += step) {
    crc = crc32Update(crc, new Uint8Array(await blob.slice(at, at + step).arrayBuffer()));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();

function header(size: number, write: (view: DataView) => void): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  write(new DataView(bytes.buffer));
  return bytes;
}

// 1 January 2026, 00:00, in the format zip keeps dates in. Packs carry their real date in the
// manifest; a fixed one here keeps the same pack byte-for-byte the same each time it is exported.
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

/** Builds a stored (uncompressed) zip archive. */
export async function zipStored(files: readonly ZipInput[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const size = file.data.size;
    if (size > ZIP_LIMIT) throw new Error('This map is too large to export as one file.');
    const crc = await crc32(file.data);
    const local = header(30 + name.length, (v) => {
      v.setUint32(0, 0x04034b50, true);
      v.setUint16(4, 20, true); // version needed
      v.setUint16(6, 0x0800, true); // names are UTF-8
      v.setUint16(8, 0, true); // stored
      v.setUint16(10, DOS_TIME, true);
      v.setUint16(12, DOS_DATE, true);
      v.setUint32(14, crc, true);
      v.setUint32(18, size, true);
      v.setUint32(22, size, true);
      v.setUint16(26, name.length, true);
      v.setUint16(28, 0, true);
    });
    local.set(name, 30);
    const record = header(46 + name.length, (v) => {
      v.setUint32(0, 0x02014b50, true);
      v.setUint16(4, 20, true); // version made by
      v.setUint16(6, 20, true); // version needed
      v.setUint16(8, 0x0800, true);
      v.setUint16(10, 0, true);
      v.setUint16(12, DOS_TIME, true);
      v.setUint16(14, DOS_DATE, true);
      v.setUint32(16, crc, true);
      v.setUint32(20, size, true);
      v.setUint32(24, size, true);
      v.setUint16(28, name.length, true);
      v.setUint32(42, offset, true);
    });
    record.set(name, 46);
    central.push(record);
    parts.push(local, file.data);
    offset += local.length + size;
    if (offset > ZIP_LIMIT) throw new Error('This map is too large to export as one file.');
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = header(22, (v) => {
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, files.length, true);
    v.setUint16(10, files.length, true);
    v.setUint32(12, centralSize, true);
    v.setUint32(16, offset, true);
  });
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

async function bytesAt(blob: Blob, offset: number, length: number): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
}

/** Lists the files in a zip archive. Throws when the Blob is not one this code can read. */
export async function unzip(blob: Blob): Promise<ZipEntry[]> {
  const tailSize = Math.min(blob.size, 65_557);
  const tail = await bytesAt(blob, blob.size - tailSize, tailSize);
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) {
      at = i;
      break;
    }
  }
  if (at < 0) throw new Error('This is not a zip archive.');
  const endView = new DataView(tail.buffer, tail.byteOffset + at, 22);
  const count = endView.getUint16(10, true);
  const centralSize = endView.getUint32(12, true);
  const centralOffset = endView.getUint32(16, true);
  if (centralOffset === 0xffffffff || count === 0xffff) {
    throw new Error('Zip archives over 4 GB are not supported.');
  }
  const dir = await bytesAt(blob, centralOffset, centralSize);
  const view = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let pos = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > dir.length || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('The zip archive is damaged.');
    }
    const method = view.getUint16(pos + 10, true);
    const packed = view.getUint32(pos + 20, true);
    const size = view.getUint32(pos + 24, true);
    const nameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(dir.subarray(pos + 46, pos + 46 + nameLength));
    pos += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith('/')) continue;
    entries.push({
      name,
      size,
      async blob() {
        const local = await bytesAt(blob, localOffset, 30);
        const lv = new DataView(local.buffer, local.byteOffset, 30);
        if (lv.getUint32(0, true) !== 0x04034b50) throw new Error('The zip archive is damaged.');
        const start = localOffset + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
        const raw = blob.slice(start, start + packed);
        if (method === 0) return raw;
        if (method !== 8)
          throw new Error('The zip archive uses a compression this app cannot read.');
        const out = inflateSync(new Uint8Array(await raw.arrayBuffer()), {
          out: new Uint8Array(size),
        });
        return new Blob([out]);
      },
    });
  }
  return entries;
}
