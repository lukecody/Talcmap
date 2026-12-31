// Small shared components over the kit's classes.

import type { ComponentChildren, JSX } from 'preact';
import { Icon } from './Icon.js';
import type { MenuItemProps } from './layer.js';

/** One row of a menu. */
export function MenuItem(props: MenuItemProps): JSX.Element {
  return (
    <button
      type="button"
      class={`k-mi${props.class ? ' ' + props.class : ''}`}
      role={props.checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={props.checked}
      disabled={props.disabled}
      onClick={props.onSelect}
    >
      {props.lead ?? (props.icon ? <Icon name={props.icon} /> : null)}
      {typeof props.label === 'string' ? <span>{props.label}</span> : props.label}
      {props.checked ? (
        <span class="r">
          <Icon name="tick" size={16} />
        </span>
      ) : props.hint ? (
        <span class="r">{props.hint}</span>
      ) : null}
    </button>
  );
}

/** A divider between groups of menu items. */
export function MenuSeparator(): JSX.Element {
  return <div class="k-sep" role="separator" />;
}

/** A small heading inside a menu. */
export function MenuLabel({ children }: { children: ComponentChildren }): JSX.Element {
  return <div class="k-lab">{children}</div>;
}

/** Props for {@link Seg}. */
export interface SegProps<T extends string> {
  /** Accessible name of the group. */
  label: string;
  /** The choices. `swatch` shows a colour dot before the label. */
  options: readonly { value: T; label: string; swatch?: string }[];
  /** The chosen value. */
  value: T | undefined;
  /** Called with the new choice. */
  onChange: (value: T) => void;
}

/** A segmented control: one of a few choices. */
export function Seg<T extends string>(props: SegProps<T>): JSX.Element {
  return (
    <div class="k-seg t-seg" role="group" aria-label={props.label}>
      {props.options.map((option) => (
        <button
          type="button"
          key={option.value}
          aria-pressed={option.value === props.value}
          onClick={() => props.onChange(option.value)}
        >
          {option.swatch && <i class="t-swatch" style={{ background: option.swatch }} />}
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The header row of a dialog: its title and a close button. */
export function DialogHeader({ title, close }: { title: string; close: () => void }): JSX.Element {
  return (
    <div class="k-dh">
      <h3>{title}</h3>
      <button type="button" class="k-btn icon" aria-label="Close" onClick={close}>
        <Icon name="x" />
      </button>
    </div>
  );
}

/** Unit symbol or other ready-made SVG markup, shown at a given box size. */
export function Markup({ svg, class: cls }: { svg: string; class?: string }): JSX.Element {
  return (
    <span class={cls ?? 't-svg'} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
  );
}
