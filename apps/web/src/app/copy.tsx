// Copying text, with a dialog to copy from by hand when the browser will not do it.

import { platform } from '../platform/index.js';
import { DialogHeader } from '../ui/controls.js';
import { openDialog } from '../ui/layer.js';
import { toast } from '../ui/toast.js';

/** Copies text and says so; if the platform refuses, shows the text to copy by hand. */
export async function copyWithFallback(text: string, message: string): Promise<void> {
  if (await platform().copyText(text)) {
    toast(message);
    return;
  }
  openDialog(
    (close) => (
      <>
        <DialogHeader title="Copy this" close={close} />
        <div class="k-db">
          <textarea
            class="k-in"
            rows={5}
            readOnly
            data-autofocus
            aria-label="Text to copy"
            value={text}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      </>
    ),
    { label: 'Copy this' },
  );
}
