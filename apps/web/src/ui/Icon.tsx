// Line icons on an 18 px grid, the prototype's set (drawn to match the shared kit). Features add
// their own with registerIcon.

import type { JSX } from 'preact';

const ICONS: Record<string, string> = {
  sidebar: '<rect x="2" y="3" width="14" height="12" rx="2"/><path d="M7 3v12"/>',
  locate:
    '<circle cx="9" cy="9" r="5.5"/><path d="M9 1v3M9 14v3M1 9h3M14 9h3"/><circle cx="9" cy="9" r="1" fill="currentColor"/>',
  reset: '<path d="M3 3v5h5M3 8a6 6 0 1 1 1 5"/>',
  search: '<circle cx="8" cy="8" r="5"/><path d="m12 12 4 4"/>',
  plus: '<path d="M9 3.5v11M3.5 9h11"/>',
  minus: '<path d="M3.5 9h11"/>',
  down: '<path d="M9 2.5v8M5.8 7.5 9 10.7l3.2-3.2M3 12.5v2a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-2"/>',
  upload: '<path d="M9 11V3M5.8 6 9 2.8 12.2 6M3 12.5v2a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-2"/>',
  chev: '<path d="m5 7 4 4 4-4"/>',
  x: '<path d="m5 5 8 8M13 5l-8 8"/>',
  prev: '<path d="m11 5-4 4 4 4"/>',
  next: '<path d="m7 5 4 4-4 4"/>',
  up: '<path d="m5 11 4-4 4 4"/>',
  play: '<path d="M5.5 3.8v10.4a.6.6 0 0 0 .9.5l8.2-5.2a.6.6 0 0 0 0-1L6.4 3.3a.6.6 0 0 0-.9.5z"/>',
  pause: '<path d="M6 4v10M12 4v10"/>',
  eye: '<path d="M2 9s2.6-4.5 7-4.5S16 9 16 9s-2.6 4.5-7 4.5S2 9 2 9z"/><circle cx="9" cy="9" r="1.8"/>',
  eyeoff:
    '<path d="M3 3l12 12M7.2 4.8A6.6 6.6 0 0 1 9 4.5c4.4 0 7 4.5 7 4.5a12 12 0 0 1-2 2.5M11 13.2a6.4 6.4 0 0 1-2 .3C4.6 13.5 2 9 2 9a12 12 0 0 1 2.6-3"/>',
  cursor: '<path d="M4 3l10 5.2-4.3 1.2L7.6 14z"/>',
  unit: '<rect x="2.5" y="5" width="13" height="8.5" rx=".5"/><path d="M2.5 5l13 8.5M15.5 5l-13 8.5"/>',
  line: '<path d="M2.5 13.5 7 8l4 2.5 4.5-6"/><circle cx="2.5" cy="13.5" r=".6"/><circle cx="15.5" cy="4.5" r=".6"/>',
  axis: '<path d="M2.5 11h8.5V8.5L15.5 12 11 15.5V13H2.5zM2.5 11V8"/>',
  area: '<path d="M4 6.5C4.5 3.5 9 2.5 12 4s3.5 5 2.5 7.5S9.5 16 6.5 14.5 3.5 9.5 4 6.5z"/>',
  pen: '<path d="m3.5 14.5.6-2.8 7.6-7.6a1.5 1.5 0 0 1 2.2 2.2l-7.6 7.6z"/><path d="M10.5 5.3l2.2 2.2"/>',
  ruler:
    '<path d="M2.5 12.5 12.5 2.5l3 3-10 10z"/><path d="m5.5 9.5 1.5 1.5M7.5 7.5l1 1M9.5 5.5l1.5 1.5"/>',
  undo: '<path d="M6.5 5 3 8.5 6.5 12M3.5 8.5H11a4 4 0 0 1 0 8H8"/>',
  redo: '<path d="M11.5 5 15 8.5 11.5 12M14.5 8.5H7a4 4 0 0 0 0 8h3"/>',
  bin: '<path d="M3.5 5h11M7 5V3.5h4V5M5 5l.7 9.5h6.6L13 5"/>',
  copy: '<rect x="6" y="6" width="9" height="9" rx="1.5"/><path d="M12 6V4.5A1.5 1.5 0 0 0 10.5 3h-6A1.5 1.5 0 0 0 3 4.5v6A1.5 1.5 0 0 0 4.5 12H6"/>',
  link: '<path d="M7.5 10.5a3 3 0 0 0 4.2 0l2.5-2.5a3 3 0 0 0-4.2-4.2l-.8.8M10.5 7.5a3 3 0 0 0-4.2 0L3.8 10a3 3 0 0 0 4.2 4.2l.8-.8"/>',
  key: '<rect x="2.5" y="3" width="13" height="12" rx="2"/><path d="M5.5 6.5h2M5.5 9h2M5.5 11.5h2M9.5 6.5h3M9.5 9h3M9.5 11.5h3"/>',
  phases:
    '<path d="M3 4v10M7 4h8M7 9h5M7 14h8"/><circle cx="3" cy="9" r="1.6" fill="currentColor" stroke="none"/>',
  layers:
    '<path d="M9 2.5 2.5 6 9 9.5 15.5 6z"/><path d="M2.5 9 9 12.5 15.5 9M2.5 12 9 15.5 15.5 12"/>',
  edit: '<path d="m3.5 14.5.6-2.8 7.6-7.6a1.5 1.5 0 0 1 2.2 2.2l-7.6 7.6z"/>',
  fit: '<path d="M3 6.5V3h3.5M11.5 3H15v3.5M15 11.5V15h-3.5M6.5 15H3v-3.5"/>',
  menu: '<path d="M3 5h12M3 9h12M3 13h12"/>',
  tick: '<path d="m4 9.5 3.5 3.5L14 5.5"/>',
  dots: '<path d="M4 9h.01M9 9h.01M14 9h.01" stroke-width="2.4"/>',
  image:
    '<rect x="2.5" y="3.5" width="13" height="11" rx="1.5"/><circle cx="6.5" cy="7.5" r="1.3"/><path d="m3 13 4-3.5 3 2.5 2-1.5 3 2.5"/>',
  file: '<path d="M4.5 2.5h6l3 3v10h-9z"/><path d="M10.5 2.5v3h3"/>',
  globe:
    '<circle cx="9" cy="9" r="6.5"/><path d="M2.5 9h13M9 2.5c2 2 2 11 0 13M9 2.5c-2 2-2 11 0 13"/>',
  pack: '<path d="M3 5.5 9 2.5l6 3v7l-6 3-6-3z"/><path d="M3 5.5l6 3 6-3M9 8.5v7"/>',
  present: '<rect x="2.5" y="3" width="13" height="9" rx="1"/><path d="M9 12v3M6 15.5h6"/>',
  offline:
    '<path d="M2.5 7a10 10 0 0 1 13 0M5 9.8a6.3 6.3 0 0 1 8 0M7.6 12.5a2.4 2.4 0 0 1 2.8 0"/><circle cx="9" cy="15" r=".6"/>',
  grid: '<rect x="2.5" y="2.5" width="5" height="5" rx="1"/><rect x="10.5" y="2.5" width="5" height="5" rx="1"/><rect x="2.5" y="10.5" width="5" height="5" rx="1"/><rect x="10.5" y="10.5" width="5" height="5" rx="1"/>',
  lock: '<rect x="4" y="8" width="10" height="7.5" rx="1.5"/><path d="M6 8V6a3 3 0 0 1 6 0v2"/>',
  settings:
    '<path d="M3 5.5h7M13 5.5h2M3 12.5h2M8 12.5h7"/><circle cx="11.5" cy="5.5" r="1.6"/><circle cx="6.5" cy="12.5" r="1.6"/>',
  command:
    '<path d="M6.5 6.5h5v5h-5zM6.5 6.5V5a1.5 1.5 0 1 0-1.5 1.5zM11.5 6.5V5A1.5 1.5 0 1 1 13 6.5zM6.5 11.5V13A1.5 1.5 0 1 1 5 11.5zM11.5 11.5V13a1.5 1.5 0 1 0 1.5-1.5z"/>',
};

/** Adds an icon, or replaces one. `paths` is SVG markup for an 18 x 18 box, stroked not filled. */
export function registerIcon(name: string, paths: string): void {
  ICONS[name] = paths;
}

/** True when an icon of that name exists. */
export function hasIcon(name: string): boolean {
  return Object.hasOwn(ICONS, name);
}

/** An icon as SVG text, for the few places that build markup as strings. */
export function iconMarkup(name: string, size = 18): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;
}

/** An icon. Decorative: label the button it sits in. */
export function Icon({ name, size = 18 }: { name: string; size?: number }): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? '' }}
    />
  );
}
