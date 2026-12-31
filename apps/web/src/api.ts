// The extension API in one place. A feature imports what it needs from here (or from the module
// that owns it) and plugs itself in by calling `register…` at module load; then one line in
// features/index.ts switches it on. See docs/ARCHITECTURE.md for worked examples.

// Commands: every action, with its shortcut. Menus, shortcuts and the palette read this table.
export type { Command } from './app/commands.js';
export { command, commandEnabled, commands, registerCommand, runCommand } from './app/commands.js';

// Tools: what the pointer does on the board.
export type { BoardPointer, Tool } from './tools/registry.js';
export { activeTool, registerTool, setTool, tool, tools } from './tools/registry.js';
export type { PointsToolOptions } from './tools/points-tool.js';
export { pointsTool } from './tools/points-tool.js';

// Drawing: item kinds and graphic types on the overlay.
export type {
  Drawing,
  ExtraDrawing,
  GraphicContext,
  GraphicDef,
  Handle,
  InspectorField,
  ItemDescription,
  ItemKindDef,
  PhaseView,
  Projection,
  RenderContext,
  SceneNode,
  StaticBase,
  SymbolSource,
} from './overlay/index.js';
export {
  graphicDef,
  graphicDefs,
  itemKind,
  itemKinds,
  registerGraphic,
  registerItemKind,
} from './overlay/index.js';

// Shell slots: dialogs, side panel sections, header buttons, menu entries, inspectors, widgets.
export type {
  BoardWidget,
  DialogDef,
  HeaderAction,
  InspectorDef,
  InspectorProps,
  MenuEntry,
  SidebarSection,
} from './app/slots.js';
export {
  boardWidgets,
  dialogDefs,
  headerActionList,
  inspectorFor,
  menuEntriesOf,
  registerBoardWidget,
  registerDialog,
  registerHeaderAction,
  registerInspector,
  registerMenuEntry,
  registerSidebarSection,
  showDialog,
  sidebarSections,
} from './app/slots.js';

// Search.
export type { SearchResult, SearchSource } from './app/search.js';
export { registerSearchSource, runSearch, searchSources } from './app/search.js';

// Basemaps and coordinates.
export type {
  BasemapInstance,
  BasemapProvider,
  PlaceResult,
  SnapshotRequest,
} from './map/basemaps.js';
export {
  basemapProvider,
  basemapProviders,
  openBasemap,
  registerBasemapProvider,
} from './map/basemaps.js';
export type { CoordinateFormatter } from './map/formatters.js';
export {
  coordinateFormatter,
  coordinateFormatters,
  registerCoordinateFormatter,
} from './map/formatters.js';

// Files in and out.
export type {
  ExportAction,
  ExportContext,
  ExportOption,
  ExportResult,
  Exporter,
  Importer,
} from './io/registry.js';
export {
  exporter,
  exporters,
  importers,
  registerExporter,
  registerImporter,
  slug,
} from './io/registry.js';

// The board being edited, and what is selected and showing. Change the board only through `edit`
// (or `preview` then `commitPreview` during a drag) with a pure function from @talcmap/core.
export {
  amend,
  board,
  cancelPreview,
  commitPreview,
  edit,
  preview,
  redoEdit,
  undoEdit,
} from './state/board.js';
export { brief, canEdit, phaseId, select, selectedId, selection, toolId } from './state/ui.js';

// Settings.
export type { SettingDef } from './state/settings.js';
export { registerSetting, setSetting, setting, settings } from './state/settings.js';

// Icons.
export { registerIcon } from './ui/Icon.js';

// The platform underneath.
export type {
  FetchedTile,
  FileStore,
  FileType,
  KeyValueStore,
  OpenedFile,
  Platform,
  SaveRequest,
} from './platform/index.js';
export { platform, setPlatform } from './platform/index.js';
