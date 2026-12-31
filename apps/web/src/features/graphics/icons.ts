// Icons for the graphic types, drawn from their generators. Shared with the Talc Pack viewer, so
// the Key there shows the same little drawings.

import { BUILT_IN_GRAPHIC_TYPES, TACTICAL_GRAPHICS } from '@talcmap/core';
import { registerIcon } from '../../ui/Icon.js';
import { iconPaths } from './thumb.js';

const builtIn = new Set(BUILT_IN_GRAPHIC_TYPES.map((def) => def.type));

for (const row of TACTICAL_GRAPHICS) {
  if (builtIn.has(row.type) || row.rule === 'point') continue;
  registerIcon(`g:${row.type}`, iconPaths(row));
}

// Point symbols share one icon: a marker on a staff.
registerIcon('g:point', '<path d="M5.5 15.5v-12h7.5l-2 3 2 3H5.5"/>');
registerIcon(
  'shapes',
  '<path d="M2.5 6.5 6 2.5l3.5 4z"/><rect x="10.5" y="2.5" width="5" height="5" rx=".8"/><path d="M2.5 13h9M9 10.5l2.5 2.5L9 15.5"/><circle cx="14.2" cy="13" r="1.6"/>',
);
registerIcon('text', '<path d="M4 5V3.5h10V5M9 3.5v11M7 14.5h4"/>');
registerIcon('eraser', '<path d="m3 12 6.5-7.5 5 4.3L9 15H5.5zM7.3 7.5l5 4.3M9 15h6"/>');
registerIcon(
  'front',
  '<rect x="6" y="6" width="9" height="9" rx="1.5"/><path d="M3 11V4.5A1.5 1.5 0 0 1 4.5 3H11"/>',
);
registerIcon(
  'back',
  '<rect x="3" y="3" width="9" height="9" rx="1.5"/><path d="M15 7v6.5a1.5 1.5 0 0 1-1.5 1.5H7" stroke-dasharray="2 2" stroke-linecap="butt"/>',
);
registerIcon(
  'unlock',
  '<rect x="4" y="8" width="10" height="7.5" rx="1.5"/><path d="M6 8V6a3 3 0 0 1 5.6-1.5"/>',
);
