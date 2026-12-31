import { PresetPicker } from '../../talcs/presets.js';
import { useState } from 'preact/hooks';

import { ImageMapDialog } from './ImageMap.js';
import type { JSX } from 'preact';
import { DialogHeader, Icon, toast } from '../../../ui/index.js';
import { newTrainingAreaBoard, newWorldBoard } from '../actions.js';

/** The dialog body. */
export function NewBoardDialog({ close }: { close: () => void }): JSX.Element {
  const pick = (make: () => Promise<void>): void => {
    close();
    void make().catch((error: unknown) =>
      toast(error instanceof Error ? error.message : 'Could not create a board'),
    );
  };
  const [picture, setPicture] = useState(false);
  if (picture) return <ImageMapDialog close={close} />;
  return (
    <>
      <DialogHeader title="New board" close={close} />
      <div class="k-db">
        <PresetPicker />
        <div class="t-opts">
          <button
            type="button"
            class="t-opt"
            data-map="training-area"
            data-autofocus
            onClick={() => pick(newTrainingAreaBoard)}
          >
            <span class="t-oic">
              <Icon name="grid" size={20} />
            </span>
            <span>
              <b>Training Area</b>
              <small>Invented ground for practice and teaching. Always offline.</small>
            </span>
          </button>
          <button type="button" class="t-opt" data-map="world" onClick={() => pick(newWorldBoard)}>
            <span class="t-oic">
              <Icon name="globe" size={20} />
            </span>
            <span>
              <b>Real map</b>
              <small>Anywhere in the world. Download an area to use it offline.</small>
            </span>
          </button>
        </div>
        <button type="button" class="t-opt" data-map="image" onClick={() => setPicture(true)}>
          <span class="t-oic">
            <Icon name="image" size={20} />
          </span>
          <span>
            <b>Picture map</b>
            <small>Use a scan, aerial photo or illustration offline.</small>
          </span>
        </button>
      </div>
    </>
  );
}
