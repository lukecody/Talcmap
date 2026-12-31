// A route or outline from another app should keep its vertices and have no tactical meaning.
import { svgPath } from '@talcmap/core';
import { PLAIN_LINE, registerGraphic, strokeAttrs, textAt } from '../../overlay/index.js';

registerGraphic({
  ...PLAIN_LINE,
  type: 'polyline',
  icon: 'line',
  name: 'Line',
  description: 'An imported line or track.',
  fields: [{ kind: 'text', key: 'name', label: 'Name' }],
});
registerGraphic({
  type: 'polygon',
  name: 'Area',
  icon: 'area',
  description: 'An imported outline.',
  minPoints: 3,
  geometry: 'area',
  label: (name) => name,
  outline: (_, points) => points,
  fields: [{ kind: 'text', key: 'name', label: 'Name' }],
  render(_, points, ctx) {
    if (points.length < 3) return '';
    const x = points.reduce((sum, p) => sum + p[0], 0) / points.length;
    const y = points.reduce((sum, p) => sum + p[1], 0) / points.length;
    return (
      `<path d="${svgPath(points, true, 1)}" fill="rgba(47,98,217,.08)" ${strokeAttrs(ctx.style)}/>` +
      textAt(x, y, ctx.label)
    );
  },
});
