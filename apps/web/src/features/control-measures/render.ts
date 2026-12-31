// Control measures on the overlay: the `graphic` item kind, and the five built-in graphic types
// (phase line, start line, boundary, axis of advance, objective). Pure; shared with the viewer.

import { box, textWidth } from '../../overlay/layout.js';
import type { GraphicItem, GraphicStyle, GraphicTypeDef, Point } from '@talcmap/core';
import {
  BUILT_IN_GRAPHIC_TYPES,
  HOSTILE_RED,
  findTalc,
  graphicLabel,
  graphicPlanned,
  graphicSide,
  isLocked,
  roundLonLat,
  spline,
  svgPath,
} from '@talcmap/core';
import type {
  GraphicContext,
  GraphicDef,
  InspectorField,
  RenderContext,
} from '../../overlay/index.js';
import {
  ACCENT,
  PLAIN_LINE,
  axisShape,
  colour,
  defaultHandles,
  endLabels,
  pathLength,
  graphicDef,
  hitOutline,
  num,
  registerGraphic,
  registerItemKind,
  resolveStyle,
  strokeAttrs,
  textAt,
} from '../../overlay/index.js';

function defOf(graphic: GraphicItem): GraphicDef {
  return graphicDef(graphic.type) ?? PLAIN_LINE;
}

function project(graphic: GraphicItem, ctx: RenderContext): Point[] {
  return graphic.pts.map((p) => ctx.projection.project(p));
}

function outlineOf(graphic: GraphicItem, ctx: RenderContext): { line: Point[]; closed: boolean } {
  const def = defOf(graphic);
  const pts = project(graphic, ctx);
  const line = def.outline(graphic, pts, ctx);
  return { line, closed: def.outlineClosed ?? def.geometry === 'area' };
}

/**
 * A graphic's own style with what its side and status add: hostile graphics are red and planned
 * ones dashed, unless the graphic sets a colour or a dash of its own.
 */
export function styleOf(graphic: GraphicItem, typeDefault: GraphicStyle | undefined): GraphicStyle {
  const own = { ...typeDefault, ...graphic.style };
  if (graphicSide(graphic.props) === 'hostile' && graphic.style?.colour === undefined) {
    own.colour = HOSTILE_RED;
  }
  if (graphicPlanned(graphic.props) && graphic.style?.dash === undefined) own.dash = [9, 6];
  return own;
}

/** Whose it is, and whether it is in place or only planned: fields every graphic type can use. */
export const SIDE_FIELDS: readonly InspectorField[] = [
  {
    kind: 'choice',
    key: 'props.side',
    label: 'Side',
    default: 'friendly',
    options: [
      { value: 'friendly', label: 'Friendly' },
      { value: 'hostile', label: 'Enemy', swatch: HOSTILE_RED },
    ],
  },
  {
    kind: 'choice',
    key: 'props.status',
    label: 'Status',
    default: 'present',
    options: [
      { value: 'present', label: 'In place' },
      { value: 'planned', label: 'Planned' },
    ],
  },
];

// Keep the title outside a busy objective. A short leader joins it to the
// nearest point on the actual curve, without changing any control points.
function objectiveTitle(graphic: GraphicItem, pts: Point[], ctx: RenderContext): void {
  const layout = ctx.layout;
  const title = graphicLabel(graphic);
  if (!layout || !title || pts.length < 2) return;
  const ring = spline(pts, true, 8);
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const [x, y] of ring) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2;
  const size = ctx.scale < 0.8 ? 11 : 12.5;
  const w = textWidth(title, size) + 12,
    h = size + 8;
  const candidates = [];
  if (right - left > w + 12 && bottom - top > h * 2.5) candidates.push(box(cx, bottom - 18, w, h));
  for (const gap of [18, 38, 60]) {
    for (const x of [cx, cx + w * 0.45, cx - w * 0.45]) {
      candidates.push(box(x, bottom + gap, w, h), box(x, top - gap, w, h));
    }
    candidates.push(box(right + w / 2 + gap, cy, w, h), box(left - w / 2 - gap, cy, w, h));
  }
  const placed = layout.place(candidates, true);
  // With no free space, retain the objective title and keep later text away.
  const bounds = placed ?? candidates[0]!;
  if (!placed) layout.reserve(bounds);
  const x = bounds.left + w / 2,
    y = bounds.top + h / 2;
  const ink = colour(styleOf(graphic, undefined).colour, '#151923');
  let svg = '';
  let segment: [Point, Point] | undefined;
  if (y > bottom || y < top || x < left || x > right) {
    const [a, b] = ring.reduce((best, p) =>
      Math.hypot(p[0] - x, p[1] - y) < Math.hypot(best[0] - x, best[1] - y) ? p : best,
    );
    segment = [
      [a, b],
      [x, y],
    ];
    layout.line(segment);
    svg = `<path d="M${num(a)} ${num(b)}L${num(x)} ${num(y)}" stroke="${ink}" stroke-width="1.2"/><circle cx="${num(a)}" cy="${num(b)}" r="2" fill="${ink}"/>`;
  }
  svg += `<rect x="${num(bounds.left)}" y="${num(bounds.top)}" width="${num(w)}" height="${num(h)}" rx="4" fill="#fff" fill-opacity=".97" stroke="${ink}" stroke-opacity=".35"/>`;
  svg += textAt(x, y, title, { size, weight: 700, fill: ink });
  layout.captions.set(graphic.id, { bounds, leader: segment, svg });
}

registerItemKind<GraphicItem>({
  kind: 'graphic',
  z: (graphic) => {
    const def = defOf(graphic);
    return def.z ?? (def.geometry === 'area' ? 0 : 10);
  },
  reserve(graphic, ctx) {
    const pts = project(graphic, ctx);
    if (!pts.length) return;
    if (graphic.type === 'objective' && pts.length >= 3) ctx.layout?.line(spline(pts, true, 8));
    else if (graphic.type === 'axis' && pts.length >= 2)
      ctx.layout?.line(spline(pts, false, 10), 9);
    else if (pts.length === 1)
      ctx.layout?.reserve(box(pts[0]![0], pts[0]![1], 44 * ctx.scale, 44 * ctx.scale));
    else ctx.layout?.line(pts);
  },
  caption(graphic, ctx) {
    if (graphic.type === 'objective') objectiveTitle(graphic, project(graphic, ctx), ctx);
    else if (ctx.layout && graphic.pts.length >= 2) {
      if (graphic.type === 'axis')
        ctx.layout.controlLabels.set(
          graphic.id,
          axisTitle(graphic, spline(project(graphic, ctx), false, 10), ctx),
        );
      if (['start-line', 'boundary', 'phase-line'].includes(graphic.type))
        ctx.layout.controlLabels.set(
          graphic.id,
          endLabels(
            project(graphic, ctx),
            graphicLabel(graphic),
            ctx.layout,
            ctx.scale < 0.8 ? 10 : 11.5,
          ),
        );
    }
  },
  extras(graphic, ctx) {
    const title = ctx.layout?.captions.get(graphic.id);
    return title ? [{ name: 'caption', z: 47, svg: title.svg }] : [];
  },
  render(graphic, ctx) {
    if (!graphic.pts.length) return null;
    const def = defOf(graphic);
    const gctx: GraphicContext = {
      ...ctx,
      style: resolveStyle(styleOf(graphic, def.style), undefined),
      label: graphicLabel(graphic),
    };
    return { svg: def.render(graphic, project(graphic, ctx), gctx) };
  },
  hitTest(graphic, point, tolerance, ctx) {
    const def = defOf(graphic);
    if (def.hitTest) return def.hitTest(graphic, project(graphic, ctx), point, tolerance, ctx);
    const { line, closed } = outlineOf(graphic, ctx);
    return hitOutline(line, closed, point, tolerance);
  },
  highlight(graphic, ctx) {
    const def = defOf(graphic);
    if (def.highlight) return def.highlight(graphic, project(graphic, ctx), ctx);
    const { line, closed } = outlineOf(graphic, ctx);
    if (line.length < 2) return '';
    return `<path d="${svgPath(line, closed, 1)}" fill="none" stroke="${ACCENT}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  },
  handles(graphic, ctx) {
    // A locked graphic stays as it is, so it shows no dots to drag.
    if (isLocked(graphic)) return [];
    const def = defOf(graphic);
    const pts = project(graphic, ctx);
    return def.handles
      ? def.handles(graphic, pts, ctx)
      : defaultHandles(pts, def.geometry === 'area');
  },
  reshape(graphic, move) {
    const def = defOf(graphic);
    if (def.reshape) return def.reshape(graphic, move);
    const at = roundLonLat(move.to);
    const pts =
      move.kind === 'midpoint'
        ? [...graphic.pts.slice(0, move.index), at, ...graphic.pts.slice(move.index)]
        : graphic.pts.map((p, i) => (i === move.index ? at : p));
    return { ...graphic, pts };
  },
  removeHandle(graphic, index) {
    const def = defOf(graphic);
    if (def.removeHandle) return def.removeHandle(graphic, index);
    if (graphic.pts.length <= def.minPoints) return null;
    return { ...graphic, pts: graphic.pts.filter((_, i) => i !== index) };
  },
  describe(graphic, board) {
    const def = defOf(graphic);
    const title = `${def.name} ${graphic.name}`.trim();
    const talc = findTalc(board, graphic.talc)?.name;
    return talc ? { title, detail: talc } : { title };
  },
  anchor(graphic) {
    return graphic.pts[Math.floor(graphic.pts.length / 2)] ?? null;
  },
});

// ---------- the five built-in types ----------

const core = (type: string): GraphicTypeDef => {
  const def = BUILT_IN_GRAPHIC_TYPES.find((d) => d.type === type);
  if (!def) throw new Error(`No built-in graphic type "${type}"`);
  return def;
};

const NAME: InspectorField = {
  kind: 'text',
  key: 'name',
  label: 'Name',
  maxLength: 24,
  upper: true,
};
const LINE_KIND: InspectorField = {
  kind: 'choice',
  key: 'type',
  label: 'Kind',
  options: ['phase-line', 'start-line', 'boundary'].map((type) => ({
    value: type,
    label: core(type).name,
  })),
};

function renderLine(_graphic: GraphicItem, pts: Point[], ctx: GraphicContext): string {
  return (
    `<path d="${svgPath(pts, false, 1)}" fill="none" ${strokeAttrs(ctx.style)}/>` +
    (ctx.layout?.controlLabels.get(_graphic.id) ??
      endLabels(pts, ctx.label, ctx.layout, ctx.scale < 0.8 ? 10 : 11.5))
  );
}

for (const type of ['phase-line', 'start-line', 'boundary']) {
  registerGraphic({
    ...core(type),
    icon: 'line',
    render: renderLine,
    outline: (_graphic, pts) => pts,
    fields: [LINE_KIND, NAME, ...SIDE_FIELDS],
  });
}

// Reserve the shaft name before unit captions. A short or crowded shaft gets
// an offset name with a leader rather than losing its identifier.
function axisTitle(graphic: GraphicItem, line: Point[], ctx: RenderContext): string {
  if (!graphic.name || line.length < 2) return '';
  const size = ctx.scale < 0.8 ? 9 : 11;
  const w = textWidth(graphic.name, size) + 6;
  const length = pathLength(line);
  const ink = colour(styleOf(graphic, undefined).colour, '#101012');
  for (const t of [0.45, 0.35, 0.55, 0.25, 0.65, 0.75, 0.18]) {
    if (length * t < w / 2 || length * (1 - t) < w / 2 + 20) continue;
    // Sample by distance along the shaft. Control points can be unevenly spaced.
    let remaining = length * t;
    let i = 1;
    for (; i < line.length - 1; i++) {
      const a = line[i - 1]!,
        b = line[i]!;
      const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (remaining <= span) break;
      remaining -= span;
    }
    const [ax, ay] = line[i - 1]!,
      [bx, by] = line[i]!;
    const fraction = remaining / (Math.hypot(bx - ax, by - ay) || 1);
    const x = ax + (bx - ax) * fraction,
      y = ay + (by - ay) * fraction;
    const angle = Math.atan2(by - ay, bx - ax);
    const bounds = box(
      x,
      y,
      w * Math.abs(Math.cos(angle)) + size,
      w * Math.abs(Math.sin(angle)) + size,
    );
    if (ctx.layout && !ctx.layout.clear(bounds, false)) continue;
    ctx.layout?.reserve(bounds);
    const rot = (((angle * 180) / Math.PI + 270) % 180) - 90;
    return textAt(x, y, graphic.name, {
      size,
      weight: 650,
      rot,
      fill: ink,
    });
  }

  const [x, y] = line[Math.floor(line.length / 2)]!;
  const h = size + 5;
  const slots = [22, 38, 54].flatMap((d) => [
    box(x, y - d, w, h),
    box(x, y + d, w, h),
    box(x - w / 2 - d, y, w, h),
    box(x + w / 2 + d, y, w, h),
  ]);
  const target = ctx.layout?.place(slots, true) ?? slots[0]!;
  const tx = target.left + w / 2,
    ty = target.top + h / 2;
  ctx.layout?.line([
    [x, y],
    [tx, ty],
  ]);
  return (
    `<path d="M${num(x)} ${num(y)}L${num(tx)} ${num(ty)}" stroke="${ink}"/>` +
    textAt(tx, ty, graphic.name, { size, weight: 650, fill: ink })
  );
}

registerGraphic({
  ...core('axis'),
  icon: 'axis',
  z: 20,
  render(graphic, pts, ctx) {
    if (pts.length < 2) return '';
    const line = spline(pts, false, 10);
    const shape = axisShape(line, Math.max(0.75, ctx.scale));
    const fill = colour(ctx.style.fill, 'rgba(255,255,255,.6)');
    let svg = `<path d="${svgPath(shape.outline, true, 1)}" fill="${fill}" ${strokeAttrs(ctx.style)}/>`;
    svg += ctx.layout?.controlLabels.get(graphic.id) ?? axisTitle(graphic, line, ctx);
    return svg;
  },
  outline: (_graphic, pts, ctx) =>
    pts.length < 2 ? pts : axisShape(spline(pts, false, 10), Math.max(0.75, ctx.scale)).outline,
  // The arrow is a closed shape even though its control points are an open line.
  outlineClosed: true,
  handles: (_graphic, pts) => defaultHandles(pts, false),
  fields: [NAME, ...SIDE_FIELDS],
});

registerGraphic({
  ...core('objective'),
  icon: 'area',
  render(_graphic, pts, ctx) {
    if (pts.length < 2) return '';
    const ring = spline(pts, true, 8);
    const fill = colour(ctx.style.fill, 'rgba(16,16,18,.045)');
    const cx = pts.reduce((sum, p) => sum + p[0], 0) / pts.length;
    const bottom = Math.max(...pts.map((p) => p[1]));
    return (
      `<path d="${svgPath(ring, true, 1)}" fill="${fill}" ${strokeAttrs(ctx.style)}/>` +
      (ctx.layout?.captions.has(_graphic.id)
        ? ''
        : textAt(cx, bottom - 16, ctx.label, { size: 12.5, weight: 700 }))
    );
  },
  outline: (_graphic, pts) => (pts.length < 3 ? pts : spline(pts, true, 8)),
  fields: [NAME, ...SIDE_FIELDS],
});
