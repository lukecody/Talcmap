// Exporters and importers. An exporter turns the open board into a file; an importer turns a file
// into a board. The Export dialog and "Open a board file" are driven from these two lists.

import type { Board } from '@talcmap/core';
import type { BasemapInstance } from '../map/basemaps.js';
import type { Projection, SymbolSource } from '../overlay/index.js';
import type { FileType, OpenedFile } from '../platform/index.js';

/** What an exporter is given. */
export interface ExportContext {
  /** The board to export. */
  board: Board;
  /** Id of the phase on screen. */
  phaseId: string;
  /** The view on screen, for exports of "what you can see now". Null when there is no map. */
  projection: Projection | null;
  /** The board's basemap. */
  basemap: BasemapInstance;
  /** Unit symbol drawings. */
  symbols: SymbolSource;
  /** The values of the exporter's own options, by key. */
  options: Record<string, boolean>;
}

/** A file an exporter made. */
export interface ExportResult {
  /** Suggested file name with its extension. */
  name: string;
  /** What kind of file it is. */
  type: FileType;
  /** The contents. */
  data: string | Blob;
  /** What to tell the user once it is saved, for example `Talc Pack saved · 240 KB`. */
  message: string;
}

/** An on/off option shown when the exporter is chosen. */
export interface ExportOption {
  /** Key in {@link ExportContext.options}. */
  key: string;
  /** Button label. */
  label: string;
  /** A line of explanation beside it. */
  note?: string;
}

/** Something else the exporter offers beside Download (copy an embed snippet, say). */
export interface ExportAction {
  /** Button label. */
  label: string;
  /** Icon name. */
  icon: string;
  /** Does it. Return the message to show the user. */
  run(ctx: ExportContext): Promise<string> | string;
}

/** One export format. */
export interface Exporter {
  /** Unique id: `talc-pack`, `png`, `geojson`, `talc`. */
  id: string;
  /** Name in the Export dialog. */
  label: string;
  /** What you get, in a sentence or two. */
  description: string;
  /** Icon name. */
  icon: string;
  /** A short tag beside the name, for example `Works offline`. */
  tag?: string;
  /** Position in the dialog, low first. */
  order?: number;
  /** On/off options. */
  options?: readonly ExportOption[];
  /** Other things to do with the result. */
  actions?: readonly ExportAction[];
  /** Makes the file. */
  run(ctx: ExportContext): Promise<ExportResult> | ExportResult;
}

/** One format that can be opened. */
export interface Importer {
  /** Unique id. */
  id: string;
  /** Name, for example `Talcmap board`. */
  label: string;
  /** The file types it reads. */
  types: readonly FileType[];
  /** Reads a file into a board. Throw an Error with a plain message when it cannot. */
  run(file: OpenedFile): Promise<Board>;
}

const exporterTable = new Map<string, Exporter>();
const importerTable = new Map<string, Importer>();

/** Adds an exporter, or replaces the one with the same id. */
export function registerExporter(exporter: Exporter): void {
  exporterTable.set(exporter.id, exporter);
}

/** Every exporter, in dialog order. */
export function exporters(): Exporter[] {
  return [...exporterTable.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/** The exporter with an id, or undefined. */
export function exporter(id: string): Exporter | undefined {
  return exporterTable.get(id);
}

/** Adds an importer, or replaces the one with the same id. */
export function registerImporter(importer: Importer): void {
  importerTable.set(importer.id, importer);
}

/** Every importer. */
export function importers(): Importer[] {
  return [...importerTable.values()];
}

/** Every file type any importer reads, for the open dialog. */
export function importTypes(): FileType[] {
  return importers()
    .sort((a, b) => Number(b.id === 'talc') - Number(a.id === 'talc'))
    .flatMap((i) => [...i.types]);
}

/**
 * Reads a file with the importer whose extensions match its name, or failing that each importer
 * in turn. Preserves the matching importer’s error when all fail.
 */
export async function importFile(file: OpenedFile): Promise<Board> {
  const name = file.name.toLowerCase();
  const all = importers();
  const matching = all.filter((i) =>
    i.types.some((t) => t.extensions.some((ext) => name.endsWith(ext))),
  );
  let failure: unknown;
  for (const importer of [...matching, ...all.filter((i) => !matching.includes(i))]) {
    try {
      return await importer.run(file);
    } catch (error) {
      if (!failure || !matching.length) failure = error;
    }
  }
  throw failure instanceof Error
    ? failure
    : new Error(typeof failure === 'string' ? failure : 'No importer can read that file.');
}

/** A file-name-safe version of a board title. */
export function slug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'board'
  );
}
