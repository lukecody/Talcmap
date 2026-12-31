// Keeps a live <svg> in step with a scene by patching: a node whose markup has not changed keeps
// its DOM and only has its transform or opacity updated. That is what makes it cheap to redraw
// on every frame while the camera moves.

import type { SceneNode } from './scene.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface Mounted {
  el: SVGGElement;
  svg: string;
  transform: string;
  opacity: string;
}

/** A scene mounted in a `<g>`. */
export interface SceneMount {
  /** Patches the DOM to show `nodes`, in order. */
  update(nodes: readonly SceneNode[]): void;
  /** Shifts everything by a pixel offset without touching the nodes (a pan between redraws). */
  offset(dx: number, dy: number): void;
  /** Removes everything. */
  clear(): void;
  /** How many nodes had their markup re-parsed in the last update. For measuring. */
  readonly rewritten: number;
}

/** Mounts scenes inside `parent` (an `<svg>` or `<g>` element). */
export function mountScene(parent: SVGElement): SceneMount {
  const root = document.createElementNS(SVG_NS, 'g');
  parent.appendChild(root);
  const mounted = new Map<string, Mounted>();
  let offsetText = '';
  let rewritten = 0;
  return {
    get rewritten() {
      return rewritten;
    },
    update(nodes) {
      rewritten = 0;
      const seen = new Set<string>();
      let cursor: ChildNode | null = root.firstChild;
      for (const node of nodes) {
        if (seen.has(node.key)) continue;
        seen.add(node.key);
        let m = mounted.get(node.key);
        if (!m) {
          m = { el: document.createElementNS(SVG_NS, 'g'), svg: '', transform: '', opacity: '' };
          m.el.setAttribute('data-key', node.key);
          mounted.set(node.key, m);
        }
        if (m.svg !== node.svg) {
          m.el.innerHTML = node.svg;
          m.svg = node.svg;
          rewritten++;
        }
        const transform = node.transform ?? '';
        if (m.transform !== transform) {
          if (transform) m.el.setAttribute('transform', transform);
          else m.el.removeAttribute('transform');
          m.transform = transform;
        }
        const opacity =
          node.opacity !== undefined && node.opacity < 1 ? node.opacity.toFixed(3) : '';
        if (m.opacity !== opacity) {
          if (opacity) m.el.setAttribute('opacity', opacity);
          else m.el.removeAttribute('opacity');
          m.opacity = opacity;
        }
        if (cursor === m.el) cursor = cursor.nextSibling;
        else root.insertBefore(m.el, cursor);
      }
      for (const [key, m] of mounted) {
        if (seen.has(key)) continue;
        m.el.remove();
        mounted.delete(key);
      }
    },
    offset(dx, dy) {
      const text = dx || dy ? `translate(${dx.toFixed(2)} ${dy.toFixed(2)})` : '';
      if (text === offsetText) return;
      offsetText = text;
      if (text) root.setAttribute('transform', text);
      else root.removeAttribute('transform');
    },
    clear() {
      mounted.clear();
      root.replaceChildren();
    },
  };
}
