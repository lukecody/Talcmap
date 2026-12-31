// Brief mode: the map takes over, the phases play and each shows its caption.

import { registerCommand } from '../../app/commands.js';
import { registerHeaderAction } from '../../app/slots.js';
import { setBrief } from '../../state/phases.js';
import { brief } from '../../state/ui.js';
import { setTool } from '../../tools/registry.js';

registerCommand({
  id: 'brief.toggle',
  title: 'Brief',
  group: 'View',
  icon: 'present',
  shortcut: 'B',
  run() {
    if (!brief.value) setTool('select');
    setBrief(!brief.value);
  },
});

registerCommand({
  id: 'brief.exit',
  title: 'Exit brief',
  group: 'View',
  icon: 'x',
  palette: false,
  when: () => brief.value,
  run: () => setBrief(false),
});

registerHeaderAction({ command: 'brief.toggle', icon: 'present', order: 20, compact: 'medium' });
