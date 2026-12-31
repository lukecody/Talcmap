// A scene is what the overlay renderer produces: a flat, ordered list of SVG groups. It is plain
// data, so the same scene can be patched into a live <svg> (mount.ts), written out as text for a
// PNG or a Talc Pack, or handed to a later PDF or PowerPoint exporter.

/** One group of the drawing. */
export interface SceneNode {
  /** Stable identity, used to patch the DOM instead of rebuilding it. */
  key: string;
  /** SVG markup inside the group. Nodes whose markup has not changed are not re-parsed. */
  svg: string;
  /** `transform` attribute of the group. */
  transform?: string;
  /** Opacity from 0 to 1. Opaque when absent. */
  opacity?: number;
}

/** Escapes text for use in SVG or HTML, in element content and in attribute values. */
export function esc(text: string | number | null | undefined): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A number as short text: rounded to `places` decimal places, never `-0`. */
export function num(v: number, places = 1): string {
  const k = 10 ** places;
  return String(Math.round(v * k) / k + 0);
}

/**
 * A colour from a board, safe to put in an attribute. Board files are untrusted, so anything
 * that does not look like a plain CSS colour falls back.
 */
export function colour(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^[#a-zA-Z0-9(),.%\s-]{1,48}$/.test(value) ? value : fallback;
}

/** One node as an SVG `<g>` element. */
export function nodeToSvg(node: SceneNode): string {
  const t = node.transform ? ` transform="${esc(node.transform)}"` : '';
  const o =
    node.opacity !== undefined && node.opacity < 1 ? ` opacity="${num(node.opacity, 3)}"` : '';
  return `<g${t}${o}>${node.svg}</g>`;
}

/** A whole scene as SVG markup (the contents of an `<svg>` element). */
export function sceneToSvg(nodes: readonly SceneNode[]): string {
  return nodes.map(nodeToSvg).join('');
}

/** Screen text in the overlay's house style: dark, with a white halo so it reads over the map. */
export function textAt(
  x: number,
  y: number,
  text: string,
  options: { size?: number; weight?: number; fill?: string; rot?: number; scale?: number } = {},
): string {
  const k = options.scale ?? 1;
  const rot =
    options.rot === undefined ? '' : ` transform="rotate(${num(options.rot)} ${num(x)} ${num(y)})"`;
  return (
    `<text x="${num(x)}" y="${num(y)}" font-size="${num((options.size ?? 11.5) * k, 2)}" ` +
    `font-weight="${options.weight ?? 600}" fill="${options.fill ?? '#101012'}" text-anchor="middle" ` +
    `dominant-baseline="central" stroke="#fff" stroke-width="${num(3.2 * k, 2)}" paint-order="stroke" ` +
    `stroke-linejoin="round"${rot}>${esc(text)}</text>`
  );
}
