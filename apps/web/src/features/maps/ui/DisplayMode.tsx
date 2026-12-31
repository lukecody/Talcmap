import type { JSX } from 'preact';
import { displayMode } from '../../../map/view.js';
import { setSetting } from '../../../state/settings.js';
import { Icon, MenuItem, MenuLabel, openMenu } from '../../../ui/index.js';
import type { DisplayMode } from '../../../overlay/layout.js';

const modes = {
  military: { label: 'Military', detail: 'Full unit and terrain detail' },
  balanced: { label: 'Balanced', detail: 'Formations where space allows' },
  briefing: { label: 'Briefing', detail: 'Unit IDs and key places' },
} satisfies Record<DisplayMode, { label: string; detail: string }>;

/** A small density key, legible even where only the icon fits. */
function DetailIcon({ mode }: { mode: DisplayMode }): JSX.Element {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    >
      <path d="M2 3.5h14M2 14.5h14" />
      {mode === 'military' && <path d="M2 7.2h14M2 10.8h14" />}
      {mode === 'balanced' && <path d="M2 9h14" />}
    </svg>
  );
}

export function DisplayModeButton(): JSX.Element {
  const current = displayMode.value;
  const label = modes[current].label;
  return (
    <button
      type="button"
      class="t-tool m-display"
      aria-label={'Display mode, ' + label}
      data-tip={'Display mode · ' + label}
      aria-haspopup="menu"
      onClick={(event) =>
        openMenu(
          event.currentTarget,
          (close) => (
            <>
              <MenuLabel>Display mode</MenuLabel>
              {(Object.keys(modes) as DisplayMode[]).map((mode) => (
                <MenuItem
                  key={mode}
                  class="m-density"
                  checked={current === mode}
                  lead={<DetailIcon mode={mode} />}
                  label={
                    <span>
                      {modes[mode].label}
                      <small>{modes[mode].detail}</small>
                    </span>
                  }
                  onSelect={() => {
                    close();
                    if (current !== mode) setSetting('map.displayMode', mode);
                  }}
                />
              ))}
            </>
          ),
          { label: 'Display mode', align: 'right', minWidth: 274 },
        )
      }
    >
      <DetailIcon mode={current} />
      <span>{label}</span>
      <Icon name="chev" size={12} />
    </button>
  );
}
