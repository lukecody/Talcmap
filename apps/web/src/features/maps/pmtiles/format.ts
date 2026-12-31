// The PMTiles version 3 archive format: a writer, and a reader for the directory. One file holds
// a whole pyramid of tiles: a 127-byte header, a root directory inside the first 16 KiB, JSON
// metadata, leaf directories when the root would overflow, then the tiles in Hilbert tile-id
// order. Directories are lists of varints, gzip-compressed. Identical tiles are stored once.
//
// The `pmtiles` package reads archives but cannot write them, so the writer is here. It builds
// the archive as a list of Blob parts rather than one buffer: tiles already on disk are passed
// through as slices of their file and never loaded into memory.
//
// Specification: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md

import { gunzipSync, gzipSync } from 'fflate';
import type { Bounds } from '@talcmap/core';
import { tileFromId } from '@talcmap/core';

/** Bytes of the fixed header. */
export const HEADER_BYTES = 127;
/** The header and the root directory must fit in this many bytes. */
export const ROOT_AREA_BYTES = 16_384;

/** What the tiles are, as the header's tile type byte. */
export const TILE_TYPE = { unknown: 0, mvt: 1, png: 2, jpeg: 3, webp: 4, avif: 5, mlt: 6 } as const;
/** How bytes are compressed, as the header's compression bytes. */
export const COMPRESSION = { unknown: 0, none: 1, gzip: 2, brotli: 3, zstd: 4 } as const;

/** One row of a directory. A run length of 0 marks a pointer to a leaf directory. */
export interface DirectoryEntry {
  /** First tile id the row covers. */
  tileId: number;
  /** Offset of the tile in the tile data (or of the leaf in the leaf section). */
  offset: number;
  /** Byte length of the tile (or of the leaf directory). */
  length: number;
  /** How many consecutive tile ids share this tile; 0 for a leaf pointer. */
  runLength: number;
}

/** The fields of the fixed header. */
export interface PmtilesHeader {
  /** Offset of the root directory. */
  rootOffset: number;
  /** Byte length of the root directory. */
  rootLength: number;
  /** Offset of the JSON metadata. */
  metadataOffset: number;
  /** Byte length of the JSON metadata. */
  metadataLength: number;
  /** Offset of the leaf directories. */
  leafOffset: number;
  /** Byte length of all leaf directories. */
  leafLength: number;
  /** Offset of the tile data. */
  dataOffset: number;
  /** Byte length of the tile data. */
  dataLength: number;
  /** Tiles that can be asked for. */
  addressedTiles: number;
  /** Directory rows that point at tiles. */
  tileEntries: number;
  /** Distinct tile contents stored. */
  tileContents: number;
  /** True when tile data is in tile-id order. */
  clustered: boolean;
  /** Compression of directories and metadata. */
  internalCompression: number;
  /** Compression of each tile. */
  tileCompression: number;
  /** What the tiles are. */
  tileType: number;
  /** Shallowest zoom held. */
  minZoom: number;
  /** Deepest zoom held. */
  maxZoom: number;
  /** The ground covered. */
  bounds: Bounds;
  /** Zoom to open at. */
  centreZoom: number;
  /** Where to open. */
  centre: [number, number];
}

/** One tile handed to the writer. */
export interface TileInput {
  /** PMTiles tile id (see `tileId` in @talcmap/core). */
  id: number;
  /** Byte length of `part`. */
  length: number;
  /** Identifies the contents: tiles with the same key are stored once. See {@link contentKey}. */
  key: string;
  /** The bytes, already compressed as the archive's tile compression says. */
  part: Uint8Array<ArrayBuffer> | Blob;
}

/** Options for {@link buildPmtiles}. */
export interface PmtilesOptions {
  /** What the tiles are: one of {@link TILE_TYPE}. */
  tileType: number;
  /** How each tile is compressed: one of {@link COMPRESSION}. */
  tileCompression: number;
  /** The JSON metadata: `vector_layers`, `attribution`, `name` and so on. */
  metadata: Record<string, unknown>;
  /** The ground covered. Worked out from the deepest tiles when absent. */
  bounds?: Bounds;
  /** Bytes the header and root directory may use together. For tests; 16 KiB otherwise. */
  rootAreaBytes?: number;
}

/** A finished archive, as parts for a Blob. */
export interface BuiltPmtiles {
  /** The archive in order: header and root, metadata, leaves, tiles. */
  parts: BlobPart[];
  /** Total bytes. */
  size: number;
  /** The header as written. */
  header: PmtilesHeader;
  /** How many leaf directories were needed (0 when the root holds everything). */
  leaves: number;
}

class ByteWriter {
  private buf = new Uint8Array(1024);
  private len = 0;
  private room(n: number): void {
    if (this.len + n <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.len + n));
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }
  /** Appends an unsigned LEB128 varint. Safe for whole numbers up to 2^53. */
  varint(value: number): void {
    this.room(10);
    let v = value;
    while (v >= 0x80) {
      this.buf[this.len++] = (v % 0x80) | 0x80;
      v = Math.floor(v / 0x80);
    }
    this.buf[this.len++] = v;
  }
  bytes(): Uint8Array<ArrayBuffer> {
    return this.buf.slice(0, this.len);
  }
}

/** Serialises a directory: count, id deltas, run lengths, lengths, then offsets. Not compressed. */
export function serialiseDirectory(entries: readonly DirectoryEntry[]): Uint8Array<ArrayBuffer> {
  const w = new ByteWriter();
  w.varint(entries.length);
  let last = 0;
  for (const e of entries) {
    w.varint(e.tileId - last);
    last = e.tileId;
  }
  for (const e of entries) w.varint(e.runLength);
  for (const e of entries) w.varint(e.length);
  entries.forEach((e, i) => {
    const prev = entries[i - 1];
    // 0 means "straight after the previous entry"; otherwise the offset plus one.
    w.varint(prev && e.offset === prev.offset + prev.length ? 0 : e.offset + 1);
  });
  return w.bytes();
}

/** Reads a serialised (already decompressed) directory. */
export function deserialiseDirectory(bytes: Uint8Array): DirectoryEntry[] {
  let pos = 0;
  const varint = (): number => {
    let value = 0;
    let scale = 1;
    for (;;) {
      const byte = bytes[pos++];
      if (byte === undefined) throw new Error('The PMTiles directory is cut short.');
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
      scale *= 0x80;
    }
  };
  const count = varint();
  const entries: DirectoryEntry[] = [];
  let id = 0;
  for (let i = 0; i < count; i++) {
    id += varint();
    entries.push({ tileId: id, offset: 0, length: 0, runLength: 1 });
  }
  for (const e of entries) e.runLength = varint();
  for (const e of entries) e.length = varint();
  entries.forEach((e, i) => {
    const raw = varint();
    const prev = entries[i - 1];
    e.offset = raw === 0 && prev ? prev.offset + prev.length : raw - 1;
  });
  return entries;
}

function putU64(view: DataView, at: number, value: number): void {
  view.setUint32(at, value % 2 ** 32, true);
  view.setUint32(at + 4, Math.floor(value / 2 ** 32), true);
}

function getU64(view: DataView, at: number): number {
  return view.getUint32(at + 4, true) * 2 ** 32 + view.getUint32(at, true);
}

const E7 = 10_000_000;

/** The 127-byte header for a set of fields. */
export function serialiseHeader(h: PmtilesHeader): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(HEADER_BYTES);
  const view = new DataView(bytes.buffer);
  bytes.set([0x50, 0x4d, 0x54, 0x69, 0x6c, 0x65, 0x73, 3]); // "PMTiles", version 3
  putU64(view, 8, h.rootOffset);
  putU64(view, 16, h.rootLength);
  putU64(view, 24, h.metadataOffset);
  putU64(view, 32, h.metadataLength);
  putU64(view, 40, h.leafOffset);
  putU64(view, 48, h.leafLength);
  putU64(view, 56, h.dataOffset);
  putU64(view, 64, h.dataLength);
  putU64(view, 72, h.addressedTiles);
  putU64(view, 80, h.tileEntries);
  putU64(view, 88, h.tileContents);
  view.setUint8(96, h.clustered ? 1 : 0);
  view.setUint8(97, h.internalCompression);
  view.setUint8(98, h.tileCompression);
  view.setUint8(99, h.tileType);
  view.setUint8(100, h.minZoom);
  view.setUint8(101, h.maxZoom);
  view.setInt32(102, Math.round(h.bounds[0] * E7), true);
  view.setInt32(106, Math.round(h.bounds[1] * E7), true);
  view.setInt32(110, Math.round(h.bounds[2] * E7), true);
  view.setInt32(114, Math.round(h.bounds[3] * E7), true);
  view.setUint8(118, h.centreZoom);
  view.setInt32(119, Math.round(h.centre[0] * E7), true);
  view.setInt32(123, Math.round(h.centre[1] * E7), true);
  return bytes;
}

/** Reads the fixed header. Throws when the bytes are not a PMTiles version 3 archive. */
export function parseHeader(bytes: Uint8Array): PmtilesHeader {
  if (bytes.length < HEADER_BYTES || String.fromCharCode(...bytes.subarray(0, 7)) !== 'PMTiles') {
    throw new Error('This is not a PMTiles file.');
  }
  if (bytes[7] !== 3) throw new Error(`PMTiles version ${bytes[7]} is not supported.`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, HEADER_BYTES);
  return {
    rootOffset: getU64(view, 8),
    rootLength: getU64(view, 16),
    metadataOffset: getU64(view, 24),
    metadataLength: getU64(view, 32),
    leafOffset: getU64(view, 40),
    leafLength: getU64(view, 48),
    dataOffset: getU64(view, 56),
    dataLength: getU64(view, 64),
    addressedTiles: getU64(view, 72),
    tileEntries: getU64(view, 80),
    tileContents: getU64(view, 88),
    clustered: view.getUint8(96) === 1,
    internalCompression: view.getUint8(97),
    tileCompression: view.getUint8(98),
    tileType: view.getUint8(99),
    minZoom: view.getUint8(100),
    maxZoom: view.getUint8(101),
    bounds: [
      view.getInt32(102, true) / E7,
      view.getInt32(106, true) / E7,
      view.getInt32(110, true) / E7,
      view.getInt32(114, true) / E7,
    ],
    centreZoom: view.getUint8(118),
    centre: [view.getInt32(119, true) / E7, view.getInt32(123, true) / E7],
  };
}

/**
 * A key that identifies a tile's contents, for storing identical tiles once: the length and two
 * independent 32-bit hashes. Blank sea and empty elevation tiles repeat many times in a region.
 */
export function contentKey(bytes: Uint8Array): string {
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes[i]!;
    a = Math.imul(a ^ v, 0x01000193);
    b = Math.imul(b + v, 0x5bd1e995) ^ (b >>> 13);
  }
  return `${bytes.length}:${(a >>> 0).toString(36)}:${(b >>> 0).toString(36)}`;
}

function tileExtent(entries: readonly DirectoryEntry[], maxZoom: number): Bounds {
  let west = 180;
  let south = 85.0511287798066;
  let east = -180;
  let north = -85.0511287798066;
  const n = 2 ** maxZoom;
  const lat = (y: number): number =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  for (const e of entries) {
    for (let k = 0; k < e.runLength; k++) {
      const t = tileFromId(e.tileId + k);
      if (t.z !== maxZoom) continue;
      west = Math.min(west, (t.x / n) * 360 - 180);
      east = Math.max(east, ((t.x + 1) / n) * 360 - 180);
      north = Math.max(north, lat(t.y));
      south = Math.min(south, lat(t.y + 1));
    }
  }
  return west < east
    ? [west, south, east, north]
    : [-180, -85.0511287798066, 180, 85.0511287798066];
}

/**
 * Lays out a PMTiles archive. Tiles may come in any order; a tile id given twice keeps the later
 * one. Returns the parts in file order, ready for `new Blob(parts)`.
 */
export function buildPmtiles(tiles: readonly TileInput[], options: PmtilesOptions): BuiltPmtiles {
  const byId = new Map<number, TileInput>();
  for (const tile of tiles) byId.set(tile.id, tile);
  const sorted = [...byId.values()].sort((a, b) => a.id - b.id);

  // Tile data in tile-id order, each distinct content once; rows merged into runs.
  const data: BlobPart[] = [];
  const placed = new Map<string, number>();
  const entries: DirectoryEntry[] = [];
  let dataLength = 0;
  let addressed = 0;
  for (const tile of sorted) {
    let offset = placed.get(tile.key);
    if (offset === undefined) {
      offset = dataLength;
      placed.set(tile.key, offset);
      data.push(tile.part);
      dataLength += tile.length;
    }
    addressed++;
    const last = entries[entries.length - 1];
    if (last && last.offset === offset && last.tileId + last.runLength === tile.id) {
      last.runLength++;
    } else {
      entries.push({ tileId: tile.id, offset, length: tile.length, runLength: 1 });
    }
  }

  // The root directory must fit beside the header; when it does not, split into leaves and
  // double the leaf size until the root of pointers fits.
  const rootRoom = (options.rootAreaBytes ?? ROOT_AREA_BYTES) - HEADER_BYTES;
  let root = gzipSync(serialiseDirectory(entries));
  const leaves: Uint8Array<ArrayBuffer>[] = [];
  let leafLength = 0;
  if (root.length > rootRoom) {
    for (let leafSize = 4096; ; leafSize *= 2) {
      leaves.length = 0;
      leafLength = 0;
      const pointers: DirectoryEntry[] = [];
      for (let i = 0; i < entries.length; i += leafSize) {
        const leaf = gzipSync(serialiseDirectory(entries.slice(i, i + leafSize)));
        pointers.push({
          tileId: entries[i]!.tileId,
          offset: leafLength,
          length: leaf.length,
          runLength: 0,
        });
        leaves.push(leaf);
        leafLength += leaf.length;
      }
      root = gzipSync(serialiseDirectory(pointers));
      if (root.length <= rootRoom) break;
      if (leafSize > entries.length) throw new Error('The PMTiles root directory cannot fit.');
    }
  }

  const metadata = gzipSync(new TextEncoder().encode(JSON.stringify(options.metadata)));
  let minZoom = 0;
  let maxZoom = 0;
  if (entries.length) {
    minZoom = tileFromId(entries[0]!.tileId).z;
    const end = entries[entries.length - 1]!;
    maxZoom = tileFromId(end.tileId + end.runLength - 1).z;
  }
  const bounds = options.bounds ?? tileExtent(entries, maxZoom);
  const rootOffset = HEADER_BYTES;
  const metadataOffset = rootOffset + root.length;
  const leafOffset = metadataOffset + metadata.length;
  const dataOffset = leafOffset + leafLength;
  const header: PmtilesHeader = {
    rootOffset,
    rootLength: root.length,
    metadataOffset,
    metadataLength: metadata.length,
    leafOffset,
    leafLength,
    dataOffset,
    dataLength,
    addressedTiles: addressed,
    tileEntries: entries.length,
    tileContents: placed.size,
    clustered: true,
    internalCompression: COMPRESSION.gzip,
    tileCompression: options.tileCompression,
    tileType: options.tileType,
    minZoom,
    maxZoom,
    bounds,
    centreZoom: Math.max(minZoom, Math.min(maxZoom, Math.round((minZoom + maxZoom) / 2))),
    centre: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
  };
  return {
    parts: [serialiseHeader(header), root, metadata, ...leaves, ...data],
    size: dataOffset + dataLength,
    header,
    leaves: leaves.length,
  };
}

function inflate(bytes: Uint8Array, compression: number): Uint8Array {
  if (compression === COMPRESSION.none || compression === COMPRESSION.unknown) return bytes;
  if (compression === COMPRESSION.gzip) return gunzipSync(bytes);
  throw new Error('This PMTiles file uses a compression Talcmap cannot read.');
}

async function slice(blob: Blob, offset: number, length: number): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
}

/** What {@link readArchiveIndex} finds in an archive. */
export interface ArchiveIndex {
  /** The header. */
  header: PmtilesHeader;
  /** The JSON metadata. */
  metadata: Record<string, unknown>;
  /** Every row that points at a tile, in tile-id order, leaves flattened in. */
  entries: DirectoryEntry[];
}

/** Reads the header, the metadata and the whole directory of an archive held in a Blob. */
export async function readArchiveIndex(blob: Blob): Promise<ArchiveIndex> {
  const header = parseHeader(await slice(blob, 0, HEADER_BYTES));
  const directory = async (offset: number, length: number): Promise<DirectoryEntry[]> =>
    deserialiseDirectory(inflate(await slice(blob, offset, length), header.internalCompression));
  const entries: DirectoryEntry[] = [];
  const walk = async (rows: DirectoryEntry[], depth: number): Promise<void> => {
    if (depth > 4) throw new Error('The PMTiles directory is nested too deeply.');
    for (const row of rows) {
      if (row.runLength > 0) entries.push(row);
      else await walk(await directory(header.leafOffset + row.offset, row.length), depth + 1);
    }
  };
  await walk(await directory(header.rootOffset, header.rootLength), 0);
  let metadata: Record<string, unknown> = {};
  if (header.metadataLength) {
    try {
      const text = new TextDecoder().decode(
        inflate(
          await slice(blob, header.metadataOffset, header.metadataLength),
          header.internalCompression,
        ),
      );
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === 'object') metadata = parsed as Record<string, unknown>;
    } catch {
      metadata = {};
    }
  }
  return { header, metadata, entries };
}
