// Tactical graphics: the library of control measures, tasks and obstacles, the tools that draw
// them and the palette they are chosen from. How each type is drawn lives in render.ts, which the
// Talc Pack viewer shares.

import { registerCommand } from '../../app/commands.js';
import { canEdit } from '../../state/ui.js';
import { registerTool } from '../../tools/registry.js';
import './graphics.css';
import './icons.js';
import {
  ChangeButton,
  PalettePanel,
  drawType,
  openPalette,
  picking,
  rememberGraphic,
} from './palette.js';
import './ranges.js';
import './render.js';
import './snap.js';
import { drawTool } from './tool.js';

// The three graphics used most keep a button and a key of their own.
registerTool(
  drawTool({
    id: 'line',
    label: 'Phase line',
    icon: 'line',
    shortcut: 'L',
    order: 30,
    type: () => 'phase-line',
    hint: 'Click to add points. Double-click or Enter to finish.',
    drawn: rememberGraphic,
  }),
);

registerTool(
  drawTool({
    id: 'axis',
    label: 'Axis of advance',
    icon: 'axis',
    shortcut: 'A',
    order: 40,
    type: () => 'axis',
    hint: 'Click from the start of the axis to its tip. Double-click or Enter to finish.',
    drawn: rememberGraphic,
  }),
);

registerTool(
  drawTool({
    id: 'area',
    label: 'Objective',
    icon: 'area',
    shortcut: 'O',
    order: 50,
    type: () => 'objective',
    hint: 'Click around the objective. Double-click or Enter to close it.',
    drawn: rememberGraphic,
  }),
);

// Everything else is one tool and a palette.
registerTool(
  drawTool({
    id: 'graphics',
    label: 'Graphics',
    icon: 'shapes',
    order: 55,
    type: () => drawType.value,
    drawn: rememberGraphic,
    Extra: ChangeButton,
    Panel: PalettePanel,
    panelOpen: () => picking.value,
    onActivate() {
      picking.value = true;
    },
    onKey(event) {
      if (event.key === 'Escape' && picking.value) {
        picking.value = false;
        return true;
      }
      return false;
    },
  }),
);

registerCommand({
  id: 'graphics.palette',
  title: 'Graphics palette',
  group: 'Tools',
  icon: 'shapes',
  shortcut: 'G',
  when: canEdit,
  run: openPalette,
});

// Pressing the toolbar button again while the tool is active brings the palette back.
if (typeof document !== 'undefined') {
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('.t-tool[data-tool="graphics"]')) picking.value = true;
  });
}
