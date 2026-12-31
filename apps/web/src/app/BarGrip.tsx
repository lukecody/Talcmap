import type { JSX } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { setSetting, setting } from '../state/settings.js';
import { canEdit } from '../state/ui.js';

const bars = ['Tools', 'Phases', 'Zoom', 'Selection', 'Map'] as const;
type Bar = (typeof bars)[number];
const key = (bar: Bar) => 'layout.' + bar;

export function resetBars(): void {
  for (const name of bars) setSetting(key(name), '');
}

type Position = { x: number; y: number };
const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));
const snap = (n: number, max: number) =>
  [0, max, max / 2].find((v) => Math.abs(n - v) < 10) ?? clamp(n, max);

// Store fractions of the available travel, so an edge stays docked when a panel opens.
// CSS owns the default positions and the compact phone layout.
export function BarGrip({ name }: { name: Bar }): JSX.Element | null {
  const ref = useRef<HTMLButtonElement>(null);
  const enabled = canEdit();
  const saved = setting<string>(key(name)).value;
  useLayoutEffect(() => {
    const grip = ref.current;
    const bar = grip?.parentElement;
    const board = bar?.closest<HTMLElement>('.t-board');
    if (!grip || !bar || !board) return;
    let drag: { id: number; x: number; y: number; dx: number; dy: number; moved: boolean } | null =
      null;
    const limits = () => {
      const r = board.getBoundingClientRect();
      const inspector = board.querySelector<HTMLElement>('.t-insp');
      const left = r.left + 31;
      const top = r.top + (board.querySelector('.t-marking') ? 53 : 27);
      const width = r.right - (inspector?.offsetWidth ?? 0) - 13 - left - bar.offsetWidth;
      const height = r.bottom - 13 - top - bar.offsetHeight;
      return { left, top, width: Math.max(0, width), height: Math.max(0, height) };
    };
    const move = (point: Position, commit: boolean, magnet = false) => {
      const { left, top, width, height } = limits();
      const bound = magnet ? snap : clamp;
      const x = bound(point.x - left, width);
      const y = bound(point.y - top, height);
      const origin = board.getBoundingClientRect();
      bar.style.left = left - origin.left - 1 + x + 'px';
      bar.style.top = top - origin.top - 1 + y + 'px';
      bar.dataset.moved = '';
      if (commit) setSetting(key(name), [x / (width || 1), y / (height || 1)].join(','));
    };
    const layout = () => {
      if (drag) return;
      const [x, y] = String(saved ?? '')
        .split(',')
        .map(Number);
      if (!grip.offsetWidth || x === undefined || y === undefined || !Number.isFinite(x + y)) {
        bar.style.removeProperty('left');
        bar.style.removeProperty('top');
        delete bar.dataset.moved;
        return;
      }
      const l = limits();
      move({ x: l.left + x * l.width, y: l.top + y * l.height }, false);
    };
    const observer = new ResizeObserver(layout);
    observer.observe(board);
    observer.observe(bar);
    const changes = new MutationObserver(layout);
    changes.observe(board, { childList: true, attributes: true, attributeFilter: ['class'] });
    layout();
    // A click on an already moved bar must not snap or save its position again.
    // Capture only after a real drag so WebKit can deliver both clicks to the grip.
    grip.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      const rect = bar.getBoundingClientRect();
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        dx: e.clientX - rect.left,
        dy: e.clientY - rect.top,
        moved: false,
      };
    };
    const dragMove = (e: PointerEvent) => {
      if (e.pointerId !== drag?.id || !(e.buttons & 1)) return;
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
        grip.setPointerCapture(e.pointerId);
        drag.moved = true;
        bar.dataset.dragging = '';
      }
      move({ x: e.clientX - drag.dx, y: e.clientY - drag.dy }, false, true);
    };
    const dragEnd = (e: PointerEvent) => {
      if (e.pointerId !== drag?.id) return;
      const end = drag;
      drag = null;
      delete bar.dataset.dragging;
      if (end.moved) move({ x: e.clientX - end.dx, y: e.clientY - end.dy }, true, true);
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId !== drag?.id) return;
      drag = null;
      delete bar.dataset.dragging;
      layout();
    };
    const reset = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const control = event.target.closest('button, input, a, select');
      if (control && control !== grip) return;
      drag = null;
      delete bar.dataset.dragging;
      setSetting(key(name), '');
    };
    bar.addEventListener('dblclick', reset);
    window.addEventListener('pointermove', dragMove);
    window.addEventListener('pointerup', dragEnd);
    window.addEventListener('pointercancel', cancel);
    grip.addEventListener('lostpointercapture', cancel);
    grip.onkeydown = (e) => {
      const step = e.shiftKey ? 40 : 8;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Home') return setSetting(key(name), '');
      const r = bar.getBoundingClientRect();
      move(
        {
          x: r.left + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0),
          y: r.top + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0),
        },
        true,
      );
    };
    return () => {
      bar.removeEventListener('dblclick', reset);
      window.removeEventListener('pointermove', dragMove);
      window.removeEventListener('pointerup', dragEnd);
      window.removeEventListener('pointercancel', cancel);
      grip.removeEventListener('lostpointercapture', cancel);
      observer.disconnect();
      changes.disconnect();
      delete bar.dataset.dragging;
      delete bar.dataset.moved;
      bar.style.removeProperty('left');
      bar.style.removeProperty('top');
      grip.onpointerdown = grip.onkeydown = null;
    };
  }, [name, saved, enabled]);
  if (!enabled) return null;
  return (
    <button
      type="button"
      class="t-grip"
      ref={ref}
      aria-label={'Move ' + name + ' bar'}
      data-tip="Drag to move · Double-click to reset"
      onClick={(event) => {
        if (!event.detail) setSetting(key(name), '');
      }}
    >
      <span />
    </button>
  );
}
