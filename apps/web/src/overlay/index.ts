// The overlay: pure drawing of a board for a projection. See docs/ARCHITECTURE.md.

export type { CameraLimits, CameraView, Projection } from './projection.js';
export {
  clampView,
  fitView,
  mercatorProjection,
  panView,
  viewBounds,
  zoomView,
} from './projection.js';
export type { SceneNode } from './scene.js';
export { colour, esc, nodeToSvg, num, sceneToSvg, textAt } from './scene.js';
export type { AxisShape } from './geometry.js';
export {
  axisShape,
  distToPolyline,
  distToSegment,
  mid,
  pathLength,
  pointInPolygon,
  thin,
} from './geometry.js';
export type { SymbolImage, SymbolSource, SymbolSubject } from './symbols.js';
export {
  MISSING_SYMBOL,
  SYMBOL_SIZE,
  cachedSymbols,
  fitSymbol,
  symbolKey,
  tableSymbols,
} from './symbols.js';
export type {
  Drawing,
  ExtraDrawing,
  GraphicContext,
  GraphicDef,
  Handle,
  HandleMove,
  InspectorField,
  ItemDescription,
  ItemKindDef,
  PhaseView,
  RenderContext,
  ResolvedStyle,
} from './registry.js';
export {
  graphicDef,
  graphicDefs,
  itemKind,
  itemKinds,
  registerGraphic,
  registerItemKind,
  resolveStyle,
} from './registry.js';
export type { Hit, HitOptions, SceneInput } from './render.js';
export { hitTest, inView, renderScene, sceneContext, screenScale } from './render.js';
export {
  ACCENT,
  PLAIN_LINE,
  defaultHandles,
  draftMarkup,
  endLabels,
  hitOutline,
  lineThrough,
  strokeAttrs,
} from './graphics.js';
export type { BaseGrid, BaseLabel, EdgeLabel, ImageBase, StaticBase, SvgBase } from './base.js';
export { baseNodes, edgeLabels } from './base.js';
export type { SceneMount } from './mount.js';
export { mountScene } from './mount.js';
