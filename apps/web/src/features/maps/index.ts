// Real-world maps that work offline. This file registers the pieces; nothing here touches the
// network, and everything that needs MapLibre is loaded when a real-map board is first opened.
//
//   provider.ts   the `world` basemap: style, status line, place search, elevation, snapshots
//   tiles/        the tile resolver (packs first, then the network) and the talc:// protocol
//   style/        the topographic planning style, and styles for imported maps
//   packs/        region packs: planning, downloading, storage, export and import, place index
//   pmtiles/      the PMTiles writer and reader
//   ui/           the dialogs and the widgets over the map
//
// See docs/features/maps.md.

import './maps.css';
import './ui/MapControls.js';
import './config.js';
import './provider.js';
import { registerCommand } from '../../app/commands.js';
import {
  registerBoardWidget,
  registerDialog,
  registerMenuEntry,
  showDialog,
} from '../../app/slots.js';
import { canEdit, screen } from '../../state/ui.js';
import { newTrainingAreaBoard, newWorldBoard } from './actions.js';
import { activeMap } from './provider.js';
import { coverage, framing } from './state.js';
import { ChangeMapDialog } from './ui/ChangeMap.js';
import { CoverageWidget } from './ui/Coverage.js';
import { DownloadWidget } from './ui/Download.js';
import { Keeper } from './ui/Keeper.js';
import { NewBoardDialog } from './ui/NewBoard.js';
import { NoticeWidget } from './ui/Notice.js';
import { OfflineMapsDialog } from './ui/OfflineMaps.js';
import { h } from 'preact';

export { SETTINGS, DEFAULT_ENDPOINTS, DOWNLOAD_LIMITS, mapHosts } from './config.js';
export { worldElevation, searchInstalledPlaces, mapStatus, statusText } from './provider.js';
export { resolveTile, TileUnavailable, tileStats } from './tiles/resolver.js';
export type { ResolvedTile, TileLayer } from './tiles/resolver.js';
export { packs, loadPacks, renamePack, deletePack } from './packs/library.js';
export { exportPack, importMapBlob, importMapFile, packToBlob } from './packs/transfer.js';
export { startDownload, continueDownload, stopDownload, download } from './packs/download.js';
export { estimatePack, planTiles } from './packs/plan.js';
export type { PackManifest } from './packs/types.js';

registerDialog({
  id: 'maps-new-board',
  title: 'New board',
  render: (_props, close) => h(NewBoardDialog, { close }),
});
registerDialog({
  id: 'maps-offline',
  title: 'Offline maps',
  wide: true,
  render: (_props, close) => h(OfflineMapsDialog, { close }),
});
registerDialog({
  id: 'maps-change',
  title: 'Map',
  render: (_props, close) => h(ChangeMapDialog, { close }),
});

const inEditor = (): boolean => screen.value === 'editor';
const onWorld = (): boolean => inEditor() && activeMap.value !== null;

// "New board" now asks which map. The two direct commands are in the palette as well.
registerCommand({
  id: 'board.new',
  title: 'New board',
  group: 'Board',
  icon: 'plus',
  run: () => void showDialog('maps-new-board'),
});
registerCommand({
  id: 'board.new-training-area',
  title: 'New board on the Training Area',
  group: 'Board',
  icon: 'grid',
  run: () => void newTrainingAreaBoard(),
});
registerCommand({
  id: 'board.new-world',
  title: 'New board on a real map',
  group: 'Board',
  icon: 'globe',
  run: () => void newWorldBoard(),
});
registerCommand({
  id: 'board.change-map',
  title: 'Change the map',
  group: 'Board',
  icon: 'globe',
  when: () => inEditor() && canEdit(),
  run: () => void showDialog('maps-change'),
});
registerCommand({
  id: 'maps.offline',
  title: 'Offline maps',
  group: 'Map',
  icon: 'offline',
  run: () => void showDialog('maps-offline'),
});
registerCommand({
  id: 'maps.download',
  title: 'Download this area for offline use',
  group: 'Map',
  icon: 'down',
  when: () => onWorld() && activeMap.value?.kind === 'topo',
  run: () => {
    framing.value = true;
  },
});
registerCommand({
  id: 'maps.coverage',
  title: 'Show or hide offline coverage',
  group: 'Map',
  icon: 'layers',
  when: onWorld,
  run: () => {
    coverage.value = !coverage.value;
  },
});

registerMenuEntry({ menu: 'board', command: 'maps.offline', order: 65, group: 'app' });

registerBoardWidget({ id: 'maps-keeper', order: 1, Component: Keeper });
registerBoardWidget({ id: 'maps-coverage', order: 2, Component: CoverageWidget });
registerBoardWidget({ id: 'maps-download', order: 60, Component: DownloadWidget });
registerBoardWidget({ id: 'maps-notice', order: 61, Component: NoticeWidget });
