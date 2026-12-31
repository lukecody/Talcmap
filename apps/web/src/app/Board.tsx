// The board: the map, the plan drawn over it, the surface that takes gestures, and whatever
// floats on top (toolbar, zoom buttons, phase bar, readout, inspector, widgets from features).

import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { findItem } from '@talcmap/core';
import type { GestureTarget } from '../map/gestures.js';
import { attachGestures } from '../map/gestures.js';
import { basemap, camera, hitAt, projection } from '../map/view.js';
import { framing } from '../features/maps/state.js';
import { BarGrip } from './BarGrip.js';
import { MenuItem, MenuLabel, openMenu } from '../ui/index.js';
import { edgeLabels, itemKind, fitView } from '../overlay/index.js';
import { board, canRedoEdit, canUndoEdit } from '../state/board.js';
import {
  canEdit,
  cursor,
  readoutPixel,
  hover,
  pin,
  select,
  selectedId,
  toolId,
} from '../state/ui.js';
import { activeTool, setTool, tools, toolsVersion } from '../tools/registry.js';
import { Icon } from '../ui/Icon.js';
import { runCommand, shortcutLabel, command } from './commands.js';
import { Inspector, inspectorShowing } from './Inspector.js';
import { attachOverlay } from './overlay-view.js';
import { boardWidgets, slotsVersion } from './slots.js';

/** What gestures do when nothing can be edited: tap a mark to read about it, drag to pan. */
const briefTarget: GestureTarget = {
  down(pointer) {
    const hit = hitAt(pointer.point, { tolerance: pointer.tolerance });
    select(hit ? hit.id : null);
    return 'pan';
  },
  hover(pointer) {
    cursor.value = pointer.lonLat;
    const hit = hitAt(pointer.point, { tolerance: pointer.tolerance });
    hover.value = hit ? { id: hit.id, x: pointer.point[0], y: pointer.point[1] } : null;
  },
  leave() {
    hover.value = null;
  },
};

function toolTarget(): GestureTarget {
  if (framing.peek()) return { down: () => 'pan' };
  if (!canEdit()) return briefTarget;
  const tool = activeTool();
  return {
    down: (pointer) => {
      hover.value = null;
      cursor.value = pointer.lonLat;
      return tool?.onDown?.(pointer);
    },
    drag: (pointer) => {
      cursor.value = pointer.lonLat;
      tool?.onDrag?.(pointer);
    },
    up: (pointer) => tool?.onUp?.(pointer),
    cancel: () => tool?.onCancel?.(),
    hover: (pointer) => {
      cursor.value = pointer.lonLat;
      tool?.onHover?.(pointer);
    },
    leave: () => {
      cursor.value = null;
      hover.value = null;
    },
    doubleClick: (pointer) => tool?.onDoubleClick?.(pointer),
  };
}

const toolTips: Record<string, string> = {
  select: 'Move or select marks',
  unit: 'Place a unit symbol',
  line: 'Trace a phase line',
  axis: 'Draw an advance arrow',
  area: 'Outline an objective',
  graphics: 'Browse shapes and symbols',
  text: 'Add a label',
  ink: 'Sketch freehand',
  measure: 'Check distance and bearing',
};

function Toolbar(): JSX.Element {
  const version = toolsVersion.value;
  const active = toolId.value;
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    // Measure the actual button so hidden tools and the horizontal phone layout work too.
    const position = () => {
      const button = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!button?.offsetWidth) {
        el.style.removeProperty('--tool-position');
        return;
      }
      el.style.setProperty(
        '--tool-position',
        `translate(${button.offsetLeft}px, ${button.offsetTop}px)`,
      );
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el);
    return () => observer.disconnect();
  }, [active, version]);
  const undo = command('edit.undo');
  const redo = command('edit.redo');
  return (
    <div ref={bar} class="t-tools" role="toolbar" aria-label="Tools" aria-orientation="vertical">
      <BarGrip name="Tools" />
      {tools().map((tool) => (
        <button
          type="button"
          class="t-tool"
          key={tool.id}
          data-tool={tool.id}
          aria-label={tool.label}
          aria-pressed={active === tool.id}
          data-tip={toolTips[tool.id] ?? tool.label}
          data-key={shortcutLabel(
            tool.id === 'graphics' ? command('graphics.palette')?.shortcut : tool.shortcut,
          )}
          onClick={() => setTool(tool.id)}
        >
          <Icon name={tool.icon} />
        </button>
      ))}
      <span class="t-tsep" />
      <button
        type="button"
        class="t-tool"
        aria-label="Undo"
        data-tip="Undo"
        data-key={shortcutLabel(undo?.shortcut)}
        disabled={!canUndoEdit.value}
        onClick={() => runCommand('edit.undo')}
      >
        <Icon name="undo" />
      </button>
      <button
        type="button"
        class="t-tool"
        aria-label="Redo"
        data-tip="Redo"
        data-key={shortcutLabel(redo?.shortcut)}
        disabled={!canRedoEdit.value}
        onClick={() => runCommand('edit.redo')}
      >
        <Icon name="redo" />
      </button>
    </div>
  );
}

function ZoomButtons(): JSX.Element {
  const p = projection.value;
  const map = basemap.value;
  const fit = p && map ? fitView(map.bounds, p.width, p.height).zoom : 0;
  const ratio = p ? 2 ** (p.zoom - fit) : 1;
  const world = board.value.basemap.kind === 'world';
  const stops = new Map([
    [2, 'World'],
    [5, 'Country'],
    [8, 'Region'],
    [11, 'City'],
    [13, 'Town'],
    [15, 'Street'],
    [17, 'Building'],
  ]);
  const levels = world
    ? Array.from(stops.keys(), (z) => 2 ** (z - fit))
    : [0.75, 1, 1.5, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384];
  const description = world ? 'Map zoom level' : 'Zoom relative to Fit';
  const limits = camera()?.camera.limits();
  const label = (n: number) =>
    world
      ? 'Z' + Number((fit + Math.log2(n)).toFixed(1))
      : n >= 10
        ? Math.round(n) + '×'
        : Math.round(n * 100) + '%';
  return (
    <div class="t-zoom" role="group" aria-label="Zoom">
      <BarGrip name="Zoom" />
      <button
        type="button"
        class="t-tool"
        aria-label="Zoom out"
        data-tip="Zoom out"
        data-key="−"
        onClick={() => runCommand('view.zoom-out')}
      >
        <Icon name="minus" />
      </button>
      <button
        type="button"
        class="t-tool t-level"
        aria-label={'Zoom level ' + label(ratio)}
        data-tip={description}
        aria-haspopup="menu"
        onClick={(e) =>
          openMenu(
            e.currentTarget,
            (close) => (
              <>
                <MenuLabel>{description}</MenuLabel>
                {levels
                  .filter(
                    (n) =>
                      !limits ||
                      (fit + Math.log2(n) >= limits.minZoom &&
                        fit + Math.log2(n) <= limits.maxZoom),
                  )
                  .map((n) => (
                    <MenuItem
                      key={n}
                      label={
                        world
                          ? stops.get(Math.round(fit + Math.log2(n))) + ' · ' + label(n)
                          : label(n)
                      }
                      checked={label(n) === label(ratio)}
                      onSelect={() => {
                        close();
                        camera()?.zoomBy(n / ratio);
                      }}
                    />
                  ))}
              </>
            ),
            { label: 'Zoom level', align: 'right' },
          )
        }
      >
        {label(ratio)} <Icon name="chev" size={12} />
      </button>
      <button
        type="button"
        class="t-tool"
        aria-label="Zoom in"
        data-tip="Zoom in"
        data-key="+"
        onClick={() => runCommand('view.zoom-in')}
      >
        <Icon name="plus" />
      </button>
      <button
        type="button"
        class="t-tool t-fit"
        aria-label="Fit the whole area"
        data-tip="Show the whole map"
        data-key="F"
        onClick={() => runCommand('view.fit')}
      >
        <Icon name="fit" size={16} />
        <span>Fit</span>
      </button>
    </div>
  );
}

function EdgeLabels(): JSX.Element | null {
  const p = projection.value;
  const map = basemap.value;
  if (!p || !map?.grid) return null;
  const { top, left } = edgeLabels(map.grid, map.bounds, p);
  // Keep the numbers by the ground when there is a wide empty band above it.
  const north = p.project([map.bounds[0], map.bounds[3]])[1];
  const ticks = p.width <= 560 && north > 216 && north < p.height - 182 ? north - 27 : 2;
  const corner = top.some((label) => label.at < 32);
  return (
    <div class="t-edge" aria-hidden="true" style={{ '--ticks': `${ticks}px` }}>
      {top.map((l) => (
        <span
          class="t-ex"
          key={`x${l.label}${Math.round(l.at)}`}
          style={{ left: `clamp(11px, ${l.at}px, 100% - 11px)` }}
        >
          {l.label}
        </span>
      ))}
      {left.map((l) => (
        <span
          class="t-ey"
          key={`y${l.label}${Math.round(l.at)}`}
          style={{ top: `clamp(${corner && ticks === 2 ? 26 : 9}px, ${l.at}px, 100% - 9px)` }}
        >
          {l.label}
        </span>
      ))}
    </div>
  );
}

function Hint(): JSX.Element | null {
  const tool = activeTool();
  if (!tool?.hint || !canEdit()) return null;
  const Options = tool.Options;
  return (
    <div class="t-hint" role="status">
      <span>{tool.hint}</span>
      {Options && <Options />}
      <button
        type="button"
        class="t-hx"
        aria-label="Stop drawing"
        onClick={() => setTool('select')}
      >
        <Icon name="x" size={15} />
      </button>
    </div>
  );
}

function Tip(): JSX.Element | null {
  const h = hover.value;
  const p = projection.value;
  const item = h ? findItem(board.value, h.id) : undefined;
  const words = item ? itemKind(item.kind)?.describe?.(item, board.value) : undefined;
  if (!h || !p || !words?.title) return null;
  const flip = h.y > p.height - 80;
  const style = {
    left: `${Math.max(8, Math.min(h.x + 14, p.width - 230))}px`,
    ...(flip ? { bottom: `${p.height - h.y + 10}px` } : { top: `${h.y + 16}px` }),
  };
  return (
    <div class="t-tip" style={style} role="tooltip">
      <b>{words.title}</b>
      {words.detail && <small>{words.detail}</small>}
    </div>
  );
}

/** Props for {@link Board}. */
export interface BoardProps {
  /**
   * The map itself, drawn underneath everything: MapLibre in the editor, a static picture in the
   * Talc Pack viewer. It must keep `projection` in map/view.ts up to date.
   */
  children: ComponentChildren;
}

/** The map board: the map, the plan over it, the gesture surface and the floating controls. */
export function Board({ children }: BoardProps): JSX.Element {
  const surface = useRef<HTMLDivElement>(null);
  const scene = useRef<SVGGElement>(null);
  const draft = useRef<SVGGElement>(null);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!scene.current || !draft.current) return undefined;
    return attachOverlay(scene.current, draft.current);
  }, []);

  useEffect(() => {
    const el = surface.current;
    if (!el) return undefined;
    // Track the pixel independently from drawing tools. The ground underneath
    // changes when a trackpad pans the map without moving the mouse.
    const track = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        readoutPixel.value = null;
        return;
      }
      const r = el.getBoundingClientRect();
      readoutPixel.value = [e.clientX - r.left, e.clientY - r.top];
    };
    // Keep the last map pixel when the cursor moves onto a control or out of the map.
    el.addEventListener('pointermove', track);
    const detach = attachGestures(
      el,
      {
        projection: () => projection.peek(),
        panBy: (dx, dy) => camera()?.panBy(dx, dy),
        zoomBy: (factor, around) => camera()?.zoomBy(factor, around),
        panning: (on) => section.current?.classList.toggle('panning', on),
      },
      toolTarget,
    );
    return () => {
      detach();
      el.removeEventListener('pointermove', track);
      readoutPixel.value = null;
    };
  }, []);

  void slotsVersion.value;
  const tool = activeTool();
  const showing = inspectorShowing.value;
  const cls = `t-board${showing ? ' ins' : ''}`;
  return (
    <section
      class={cls}
      ref={section}
      data-tool={toolId.value}
      style={{ '--ins': showing ? 'min(360px, 100%)' : '0px' }}
    >
      {children}
      <svg class="t-ov" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g ref={scene} />
        <g ref={draft} />
      </svg>
      <div
        class="t-surface"
        ref={surface}
        role="img"
        aria-label="Map board"
        tabIndex={0}
        style={{ cursor: canEdit() ? (tool?.cursor ?? 'grab') : 'grab' }}
        onPointerDown={() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        }}
      />
      <EdgeLabels />
      {canEdit() && <Toolbar />}
      <ZoomButtons />
      {boardWidgets().map((widget) => (
        <widget.Component key={widget.id} />
      ))}
      <Hint />
      <Tip />
      <Inspector />
    </section>
  );
}

/** Clears what belongs to one board's view when another opens. */
export function resetBoardView(): void {
  hover.value = null;
  pin.value = null;
  readoutPixel.value = null;
  cursor.value = null;
  if (selectedId.peek()) select(null);
}
