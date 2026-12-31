// Exports: the Export dialog, the four built-in formats (Talc Pack, picture, GeoJSON, board
// file) and the importer that opens board files. All registered through io/registry.ts.

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { boardToGeoJSON, phaseIndex, safeParseBoard, serialiseBoard } from '@talcmap/core';
import { registerCommand } from '../../app/commands.js';
import { copyWithFallback } from '../../app/copy.js';
import { registerDialog, registerHeaderAction, showDialog } from '../../app/slots.js';
import { buildPack, embedSnippet, packHtml } from '../../io/pack.js';
import { boardPicture, markingMarkup } from '../../io/picture.js';
import { canvasBlob, inlineFontCss, svgImage } from '../../io/raster.js';
import type { ExportContext, Exporter } from '../../io/registry.js';
import { exporters, registerExporter, registerImporter, slug } from '../../io/registry.js';
import { openBasemap } from '../../map/basemaps.js';
import { coordinateFormatter } from '../../map/formatters.js';
import { basemap, projection, symbols } from '../../map/view.js';
import { viewBounds } from '../../overlay/index.js';
import { pictureProjection } from '../../io/picture.js';
import type { FileType } from '../../platform/index.js';
import { TALC_FILE, platform } from '../../platform/index.js';
import { committedBoard } from '../../state/board.js';
import { prepareSymbols, symbolExplainer } from '../../state/symbols.js';
import { phaseId } from '../../state/ui.js';
import { APP_NAME } from '../../ui/brand.js';
import { DialogHeader, Icon, toast } from '../../ui/index.js';

const HTML_FILE: FileType = { description: 'Talc Pack', mime: 'text/html', extensions: ['.html'] };
const PNG_FILE: FileType = { description: 'PNG picture', mime: 'image/png', extensions: ['.png'] };
const GEOJSON_FILE: FileType = {
  description: 'GeoJSON',
  mime: 'application/geo+json',
  extensions: ['.geojson'],
};

/** Makes the Talc Pack HTML for an export context. */
export async function talcPack(ctx: ExportContext): Promise<string> {
  const viewer = await import('virtual:talcmap-viewer');
  await prepareSymbols();
  const base = await ctx.basemap.snapshot();
  const payload = buildPack({
    board: ctx.board,
    base,
    mapName: ctx.basemap.name,
    symbols: ctx.symbols,
    explain: symbolExplainer.value,
    phaseId: ctx.phaseId,
    brief: !!ctx.options['brief'],
    formatter: ctx.basemap.formatter,
    // A raster picture of a real map is only sharp so far in.
    maxZoom: base.maxZoom ?? ctx.basemap.maxZoom,
  });
  return packHtml(payload, viewer);
}

registerExporter({
  id: 'talc-pack',
  label: 'Talc Pack',
  description:
    'One HTML file with the map, every talc and the brief. Opens in any browser with no internet. Email it, put it on a USB stick or drop it in an iframe.',
  icon: 'pack',
  tag: 'Works offline',
  order: 10,
  options: [
    {
      key: 'brief',
      label: 'Open in brief mode',
      note: 'Viewers can pan, zoom, switch talcs, read the key and step through phases. They can’t change anything.',
    },
  ],
  actions: [
    {
      label: 'Copy embed code',
      icon: 'copy',
      async run(ctx) {
        await copyWithFallback(
          embedSnippet(`${slug(ctx.board.title)}.html`, ctx.board.title),
          'Embed code copied. Put the Talc Pack file next to the page.',
        );
        return '';
      },
    },
  ],
  async run(ctx) {
    const html = await talcPack(ctx);
    return {
      name: `${slug(ctx.board.title)}.html`,
      type: HTML_FILE,
      data: html,
      message: `Talc Pack saved · ${Math.round(new Blob([html]).size / 1024)} KB`,
    };
  },
});

/** Draws the picture export: the view at double resolution with a caption strip underneath. */
export async function boardPng(ctx: ExportContext): Promise<Blob> {
  // A raster map draws exactly the ground on screen, at the picture's resolution.
  const view = ctx.projection;
  const base = await ctx.basemap.snapshot(
    view ? { bounds: viewBounds(view), width: view.width, height: view.height, scale: 2 } : {},
  );
  const p = view ?? pictureProjection(base.bounds, 1200, 840);
  const svg = boardPicture({
    board: ctx.board,
    base,
    projection: p,
    phaseId: ctx.phaseId,
    symbols: ctx.symbols,
    css: await inlineFontCss(),
    marking: false,
  });
  const banner = markingMarkup(ctx.board, p.width);
  const image = await svgImage(banner ? svg.replace(/<\/svg>$/, `${banner}</svg>`) : svg);
  const scale = 2;
  const foot = 48;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(p.width * scale);
  canvas.height = Math.round((p.height + foot) * scale);
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser cannot draw pictures.');
  g.scale(scale, scale);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, p.width, p.height + foot);
  g.drawImage(image, 0, 0, p.width, p.height);
  g.fillStyle = '#ebebee';
  g.fillRect(0, p.height, p.width, 1);
  const y = p.height + 29;
  g.fillStyle = '#101012';
  g.font = '600 14px Geist, system-ui, sans-serif';
  g.fillText(ctx.board.title, 16, y);
  const titleWidth = g.measureText(ctx.board.title).width;
  const index = Math.max(0, phaseIndex(ctx.board, ctx.phaseId));
  g.fillStyle = '#55565c';
  g.font = '400 13px Geist, system-ui, sans-serif';
  g.fillText(`Phase ${index}: ${ctx.board.phases[index]?.name ?? ''}`, 28 + titleWidth, y);
  const formatter = coordinateFormatter(ctx.basemap.formatter);
  g.textAlign = 'right';
  g.fillText(
    `${APP_NAME} · ${formatter.prefix.toLowerCase()} ${formatter.format(p.centre, 6)}`,
    p.width - 16,
    y,
  );
  return canvasBlob(canvas);
}

registerExporter({
  id: 'png',
  label: 'Picture',
  description:
    'PNG of what you can see now, at double resolution, with the board name and phase underneath.',
  icon: 'image',
  order: 20,
  async run(ctx) {
    const index = Math.max(0, phaseIndex(ctx.board, ctx.phaseId));
    return {
      name: `${slug(ctx.board.title)}-phase-${index}.png`,
      type: PNG_FILE,
      data: await boardPng(ctx),
      message: 'Picture saved',
    };
  },
});

registerExporter({
  id: 'geojson',
  label: 'GeoJSON',
  description: 'Units and control measures for this phase, with their symbol codes, for GIS tools.',
  icon: 'globe',
  order: 30,
  run(ctx) {
    // Graphics go out as they are drawn, so a GIS shows the arrow and not just its points.
    const collection = boardToGeoJSON(ctx.board, { phase: ctx.phaseId, geometry: 'drawn' });
    return {
      name: `${slug(ctx.board.title)}.geojson`,
      type: GEOJSON_FILE,
      data: JSON.stringify(collection, null, 1),
      message: 'GeoJSON saved',
    };
  },
});

registerExporter({
  id: 'talc',
  label: 'Board file (.talc)',
  description: 'Everything, to open again in Talcmap later or send to someone who will edit it.',
  icon: 'file',
  order: 40,
  run(ctx) {
    return {
      name: `${slug(ctx.board.title)}.talc`,
      type: TALC_FILE,
      data: serialiseBoard(ctx.board, 1),
      message: 'Board file saved',
    };
  },
});

registerImporter({
  id: 'talc',
  label: 'Talcmap board',
  types: [TALC_FILE],
  async run(file) {
    let json: unknown;
    try {
      json = JSON.parse(await file.text());
    } catch {
      throw new Error('it is not a board file');
    }
    const parsed = safeParseBoard(json);
    if (!parsed.ok) throw new Error(parsed.error.message);
    return parsed.board;
  },
});

/** The context exporters get for the board on screen. */
export async function exportContext(options: Record<string, boolean> = {}): Promise<ExportContext> {
  const board = committedBoard.value;
  return {
    board,
    phaseId: phaseId.value,
    projection: projection.value,
    basemap: basemap.value ?? (await openBasemap(board)),
    symbols: symbols.value,
    options,
  };
}

/** Runs an exporter and saves what it makes. Returns the saved file's name, or null. */
export async function runExport(
  exporter: Exporter,
  options: Record<string, boolean> = {},
): Promise<string | null> {
  try {
    const result = await exporter.run(await exportContext(options));
    const saved = await platform().saveFile({
      name: result.name,
      type: result.type,
      data: result.data,
    });
    if (saved) toast(result.message);
    return saved;
  } catch (error) {
    toast(`Couldn’t export: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

function ExportDialog({ close }: { close: () => void }): JSX.Element {
  const list = exporters();
  const [pick, setPick] = useState(list[0]?.id ?? '');
  const [options, setOptions] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const chosen = list.find((e) => e.id === pick);
  return (
    <>
      <DialogHeader title="Export" close={close} />
      <div class="k-db">
        <div class="t-opts t-formats" role="radiogroup" aria-label="Format">
          {list.map((e) => (
            <button
              type="button"
              class="t-opt"
              role="radio"
              key={e.id}
              data-exporter={e.id}
              aria-checked={e.id === pick}
              disabled={busy}
              onClick={() => {
                setPick(e.id);
                setOptions({});
              }}
            >
              <span class="t-oic">
                <Icon name={e.icon} size={20} />
              </span>
              <span>
                <b>
                  {e.label}
                  {e.tag && <em class="k-tag">{e.tag}</em>}
                </b>
              </span>
            </button>
          ))}
        </div>
        <div class="t-export-detail" aria-live="polite">
          <p class="k-note">{chosen?.description}</p>
          {chosen?.options?.map((option) => (
            <div class="t-packopts" key={option.key}>
              <button
                type="button"
                class="k-btn t-tog"
                disabled={busy}
                aria-pressed={!!options[option.key]}
                onClick={() => setOptions({ ...options, [option.key]: !options[option.key] })}
              >
                {option.label}
              </button>
              {option.note && <span class="k-note">{option.note}</span>}
            </div>
          ))}
        </div>
      </div>
      <div class="k-df">
        <span class="k-push" />
        {chosen?.actions?.map((action) => (
          <button
            type="button"
            class="k-btn"
            disabled={busy}
            key={action.label}
            onClick={() => {
              void (async () => {
                const message = await action.run(await exportContext(options));
                if (message) toast(message);
              })();
            }}
          >
            <Icon name={action.icon} />
            {action.label}
          </button>
        ))}
        <button
          type="button"
          class="k-btn primary"
          disabled={!chosen || busy}
          onClick={() => {
            if (!chosen) return;
            setBusy(true);
            void runExport(chosen, options).then((saved) => {
              setBusy(false);
              if (saved) close();
            });
          }}
        >
          <Icon name="down" />
          {busy ? (pick === 'video' ? 'Recording…' : 'Preparing…') : 'Download'}
        </button>
      </div>
    </>
  );
}

registerDialog({
  id: 'export',
  title: 'Export',
  wide: true,
  render: (_props, close) => <ExportDialog close={close} />,
});

registerCommand({
  id: 'export.open',
  title: 'Export',
  group: 'Board',
  icon: 'down',
  shortcut: 'Mod+E',
  run: () => void showDialog('export'),
});

for (const e of exporters()) {
  registerCommand({
    id: `export.${e.id}`,
    title: `Export: ${e.label}`,
    group: 'Board',
    icon: e.icon,
    run: () => void runExport(e),
  });
}

registerHeaderAction({
  command: 'export.open',
  icon: 'down',
  order: 40,
  primary: true,
  compact: 'narrow',
});
