// The Talc Pack viewer: a read-only board with phase stepping, playback and the brief. Built as
// one script and inlined into every pack (see build/viewer-plugin.ts and io/pack.ts). It shares
// the editor's board, overlay renderer, inspectors and phase bar; it has no MapLibre, no
// milsymbol and no storage, and it makes no requests.

import type { JSX } from 'preact';
import { render } from 'preact';
import { toggleTalc } from '@talcmap/core';
import '../styles/index.css';
import { Tooltips } from '../app/Tooltips.js';
import { Board } from '../app/Board.js';
import { registerCommand } from '../app/commands.js';
import { Header } from '../app/Header.js';
import { attachKeys } from '../app/keys.js';
import { registerHeaderAction } from '../app/slots.js';
import '../features/brief/index.js';
import '../features/chinagraph/inspector.js';
import '../features/control-measures/inspector.js';
import '../features/graphics/icons.js';
import '../features/graphics/render.js';
import '../features/exchange/render.js';
import '../features/key/index.js';
import '../features/labels/inspector.js';
import '../features/phases/index.js';
import '../features/training-area/formatter.js';
import '../features/units/inspector.js';
import '../features/view/index.js';
import type { PackPayload } from '../io/pack.js';
import { PACK_VERSION } from '../io/pack.js';
import { basemap } from '../map/view.js';
import { tableSymbols } from '../overlay/index.js';
import { board, edit, loadBoard } from '../state/board.js';
import { goPhase, setBrief } from '../state/phases.js';
import { symbolExplainer, symbolSource, tableExplainer } from '../state/symbols.js';
import { brief, screen, viewOnly } from '../state/ui.js';
import { Icon, LayerHost, MenuItem, MenuLabel, Toasts, openMenu } from '../ui/index.js';
import { StaticMap } from './StaticMap.js';

function talcsMenu(anchor: Element): void {
  openMenu(
    anchor,
    () => (
      <>
        <MenuLabel>Talcs</MenuLabel>
        {[...board.value.talcs].reverse().map((talc) => (
          <MenuItem
            key={talc.id}
            lead={<Icon name={talc.on ? 'eye' : 'eyeoff'} />}
            label={talc.name}
            onSelect={() => edit((b) => toggleTalc(b, talc.id))}
          />
        ))}
      </>
    ),
    { label: 'Talcs', align: 'right', minWidth: 220 },
  );
}

registerCommand({
  id: 'viewer.talcs',
  title: 'Talcs',
  group: 'View',
  icon: 'layers',
  run() {
    const button = document.querySelector('[data-command="viewer.talcs"]');
    if (button) talcsMenu(button);
  },
});
registerHeaderAction({ command: 'viewer.talcs', icon: 'layers', order: 5, compact: 'narrow' });

function Viewer({ pack }: { pack: PackPayload }): JSX.Element {
  return (
    <>
      <div class={`k-app t-app viewer${brief.value ? ' brief' : ''}`}>
        <main class="t-main">
          <Header search={false} />
          <Board>
            <StaticMap base={pack.base} maxZoom={pack.maxZoom} />
          </Board>
        </main>
      </div>
      <div class="k-layer">
        <LayerHost />
      </div>
      <Tooltips />
      <Toasts />
    </>
  );
}

function readPayload(): PackPayload | null {
  const text = document.getElementById('talc-pack')?.textContent;
  if (!text) return null;
  try {
    const pack = JSON.parse(text) as PackPayload;
    return pack.v === PACK_VERSION && pack.board && pack.base ? pack : null;
  } catch {
    return null;
  }
}

function start(): void {
  const root = document.getElementById('kit');
  const pack = readPayload();
  if (!root) return;
  if (!pack) {
    root.textContent = 'This Talc Pack could not be read.';
    return;
  }
  viewOnly.value = true;
  symbolSource.value = tableSymbols(pack.symbols);
  symbolExplainer.value = tableExplainer(pack.explanations ?? {});
  loadBoard(pack.board);
  goPhase(pack.phase, false);
  basemap.value = {
    name: pack.mapName,
    labels: pack.base.labels,
    style: { version: 8, sources: {}, layers: [] },
    bounds: pack.base.bounds,
    maxZoom: pack.maxZoom,
    attribution: pack.base.attribution ?? '',
    formatter: pack.formatter,
    ...(pack.base.grid ? { grid: pack.base.grid } : {}),
    snapshot: () => pack.base,
  };
  screen.value = 'editor';
  render(<Viewer pack={pack} />, root);
  attachKeys();
  if (pack.brief) setBrief(true);
}

start();
