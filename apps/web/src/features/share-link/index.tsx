// Copy link: the board travels inside the link itself, so there is nothing to upload.

import { registerCommand } from '../../app/commands.js';
import { copyWithFallback } from '../../app/copy.js';
import { registerHeaderAction } from '../../app/slots.js';
import { platform } from '../../platform/index.js';
import { committedBoard } from '../../state/board.js';
import { canEdit } from '../../state/ui.js';
import { toast } from '../../ui/toast.js';
import { boardLink } from './codec.js';

registerCommand({
  id: 'share.copy-link',
  title: 'Copy link',
  group: 'Board',
  icon: 'link',
  when: canEdit,
  async run() {
    const url = await boardLink(platform().appUrl(), committedBoard.value);
    if (url.length > 100000) {
      toast('This board is too large for a reliable link. Export a board file or Talc Pack.');
      return;
    }
    const kb = Math.round((url.length / 1024) * 10) / 10;
    await copyWithFallback(url, `Link copied · ${kb} KB, the board travels inside it`);
  },
});

registerHeaderAction({ command: 'share.copy-link', icon: 'link', order: 30, compact: 'medium' });
