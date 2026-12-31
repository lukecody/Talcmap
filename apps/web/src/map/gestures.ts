// Pointer and wheel routing for the board. One place decides what a gesture means: a tool gets
// first refusal on every press; what it does not capture pans the map; two fingers always pinch;
// Mac trackpads scroll to pan and pinch to zoom. It knows nothing about MapLibre or the tools.

import type { LonLat, Point } from '@talcmap/core';
import type { Projection } from '../overlay/index.js';

/** A pointer on the board, in board terms. */
export interface BoardPointer {
  /** Where it is, in CSS pixels from the board's top-left corner. */
  point: Point;
  /** The position under it. */
  lonLat: LonLat;
  /** The projection at the time of the event. */
  projection: Projection;
  /** Mouse, finger or pen. */
  pointerType: 'mouse' | 'touch' | 'pen';
  /** Pen (or finger) pressure from 0 to 1, or null when the device does not report it. */
  pressure: number | null;
  /** Shift held. */
  shiftKey: boolean;
  /** Alt/Option held. */
  altKey: boolean;
  /** How close counts as "on" something for this pointer, in pixels: more for fingers. */
  tolerance: number;
}

/** Who gestures are offered to: the active tool, or the read-only viewer. */
export interface GestureTarget {
  /** A press. Return `capture` to take the drag; anything else and the drag pans the map. */
  down?(pointer: BoardPointer): 'capture' | 'pan' | void;
  /** The captured drag moved. */
  drag?(pointer: BoardPointer): void;
  /** The captured drag ended normally. */
  up?(pointer: BoardPointer): void;
  /** The captured drag was taken away (a second finger, the system). Undo any preview. */
  cancel?(): void;
  /** The pointer moved with nothing pressed. */
  hover?(pointer: BoardPointer): void;
  /** The pointer left the board. */
  leave?(): void;
  /** A double click or double tap. */
  doubleClick?(pointer: BoardPointer): void;
}

/** What the gestures move. */
export interface GestureHost {
  /** The current projection, or null before the board has a size. */
  projection(): Projection | null;
  /** Drags the map by pixels. */
  panBy(dx: number, dy: number): void;
  /** Zooms by a factor about a point of the board. */
  zoomBy(factor: number, around: Point): void;
  /** Called when a pan starts and ends, for the grabbing cursor. */
  panning?(on: boolean): void;
}

function pressureOf(event: PointerEvent): number | null {
  if (event.pointerType === 'mouse') return null;
  // Devices without a pressure sensor report 0.5 while pressed (and some touchscreens 1).
  if (event.pointerType === 'pen') return event.pressure > 0 ? event.pressure : null;
  return event.pressure > 0 && event.pressure !== 0.5 && event.pressure !== 1
    ? event.pressure
    : null;
}

/**
 * Listens on `el` and routes gestures to `target()` (asked on every event, so the active tool
 * can change) and to the host. Returns a function that stops listening.
 */
export function attachGestures(
  el: HTMLElement,
  host: GestureHost,
  target: () => GestureTarget,
): () => void {
  const pointers = new Map<number, Point>();
  // Palm rejection: while a pen is drawing, touches are a hand resting on the glass. They are
  // noted here and ignored until they lift.
  const palms = new Set<number>();
  const kinds = new Map<number, string>();
  let mode: 'idle' | 'pan' | 'tool' | 'pinch' = 'idle';
  let owner = -1;
  let pinch = { distance: 1, centre: [0, 0] as Point };
  let lastTap = { time: 0, point: [0, 0] as Point };
  let lastDouble = -1e9;

  const local = (event: { clientX: number; clientY: number }): Point => {
    const r = el.getBoundingClientRect();
    return [event.clientX - r.left, event.clientY - r.top];
  };
  const describe = (event: PointerEvent | MouseEvent, at = local(event)): BoardPointer | null => {
    const projection = host.projection();
    if (!projection) return null;
    const type = 'pointerType' in event ? event.pointerType : 'mouse';
    const pointerType = type === 'touch' || type === 'pen' ? type : 'mouse';
    return {
      point: at,
      lonLat: projection.unproject(at),
      projection,
      pointerType,
      pressure: 'pressure' in event ? pressureOf(event) : null,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      tolerance: pointerType === 'touch' ? 16 : pointerType === 'pen' ? 9 : 6,
    };
  };
  const pinchState = (): { distance: number; centre: Point } => {
    const [a, b] = [...pointers.values()];
    if (!a || !b) return pinch;
    return {
      distance: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])),
      centre: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    };
  };
  const setMode = (next: typeof mode): void => {
    if ((mode === 'pan' || mode === 'pinch') !== (next === 'pan' || next === 'pinch')) {
      host.panning?.(next === 'pan' || next === 'pinch');
    }
    mode = next;
  };

  const onDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.pointerType === 'touch' && mode === 'tool' && kinds.get(owner) === 'pen') {
      palms.add(event.pointerId);
      return;
    }
    if (
      event.pointerType === 'pen' &&
      pointers.size > 0 &&
      [...kinds.values()].every((kind) => kind === 'touch')
    ) {
      // The hand came down first and the pen after it: drop the hand, give the pen the tool.
      for (const id of pointers.keys()) palms.add(id);
      pointers.clear();
      kinds.clear();
      if (mode === 'tool') target().cancel?.();
      setMode('idle');
    }
    const at = local(event);
    pointers.set(event.pointerId, at);
    kinds.set(event.pointerId, event.pointerType);
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone; nothing to capture.
    }
    if (pointers.size === 2) {
      if (mode === 'tool') target().cancel?.();
      pinch = pinchState();
      setMode('pinch');
      return;
    }
    if (pointers.size > 2) return;
    const pointer = describe(event, at);
    if (!pointer) return;
    owner = event.pointerId;
    setMode(target().down?.(pointer) === 'capture' ? 'tool' : 'pan');
  };

  const onMove = (event: PointerEvent): void => {
    if (palms.has(event.pointerId)) return;
    const at = local(event);
    const before = pointers.get(event.pointerId);
    if (!before) {
      const pointer = describe(event, at);
      if (pointer && mode === 'idle') target().hover?.(pointer);
      return;
    }
    // A mouse button released outside the window never sends pointerup.
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      onUp(event);
      return;
    }
    pointers.set(event.pointerId, at);
    if (mode === 'pan' && event.pointerId === owner) {
      host.panBy(at[0] - before[0], at[1] - before[1]);
    } else if (mode === 'tool' && event.pointerId === owner) {
      // Pens and fingers report faster than the screen draws: use every sample for smooth ink.
      const samples = event.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length > 1 ? samples : [event]) {
        const pointer = describe(sample);
        if (pointer) target().drag?.(pointer);
      }
    } else if (mode === 'pinch') {
      const next = pinchState();
      host.panBy(next.centre[0] - pinch.centre[0], next.centre[1] - pinch.centre[1]);
      host.zoomBy(next.distance / pinch.distance, next.centre);
      pinch = next;
    }
  };

  const finish = (event: PointerEvent, cancelled: boolean): void => {
    if (palms.delete(event.pointerId)) return;
    if (!pointers.has(event.pointerId)) return;
    const at = local(event);
    pointers.delete(event.pointerId);
    kinds.delete(event.pointerId);
    if (mode === 'tool' && event.pointerId === owner) {
      const pointer = describe(event, at);
      if (cancelled || !pointer) target().cancel?.();
      else target().up?.(pointer);
      setMode('idle');
    } else if (mode === 'pinch') {
      // One finger left: carry on as a pan with it.
      const [rest] = [...pointers.keys()];
      if (rest === undefined) setMode('idle');
      else {
        owner = rest;
        setMode('pan');
      }
    } else if (pointers.size === 0) {
      setMode('idle');
    }
    // Touch and pen do not send dblclick reliably: make one from two quick taps.
    if (!cancelled && event.pointerType !== 'mouse' && pointers.size === 0) {
      const time = event.timeStamp;
      if (
        time - lastTap.time < 320 &&
        Math.hypot(at[0] - lastTap.point[0], at[1] - lastTap.point[1]) < 24
      ) {
        const pointer = describe(event, at);
        if (pointer) double(pointer, time);
        lastTap = { time: 0, point: at };
      } else lastTap = { time, point: at };
    }
  };
  const onUp = (event: PointerEvent): void => finish(event, false);
  const onCancel = (event: PointerEvent): void => finish(event, true);
  const onLeave = (): void => {
    if (mode === 'idle') target().leave?.();
  };
  // Some browsers also send dblclick for a double tap: never report the same one twice.
  const double = (pointer: BoardPointer, time: number): void => {
    if (time - lastDouble < 400) return;
    lastDouble = time;
    target().doubleClick?.(pointer);
  };
  const onDouble = (event: MouseEvent): void => {
    const pointer = describe(event);
    if (pointer) double(pointer, event.timeStamp);
  };
  // iPads can report MacIntel but already pinch through the pointer handlers above.
  const mac = navigator.platform.startsWith('Mac') && navigator.maxTouchPoints < 2;
  let lastScroll = -Infinity;
  let scrolling = false;
  let safariScale: number | null = null;
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (safariScale !== null) return;
    // Chromium and Firefox send trackpad pinches as Ctrl+wheel. Ordinary pixel
    // scrolling has no device flag. Recognise common mouse notches, keeping a
    // swipe in pan mode even when its momentum passes through a notch value.
    if (mac && !event.ctrlKey && !event.metaKey && event.deltaMode === WheelEvent.DOM_DELTA_PIXEL) {
      const { deltaX, deltaY, timeStamp } = event;
      const notch = deltaY !== 0 && (deltaY % 100 === 0 || deltaY % 120 === 0);
      scrolling = deltaX !== 0 || !notch || (scrolling && timeStamp - lastScroll < 160);
      lastScroll = timeStamp;
      if (scrolling) {
        host.panBy(-deltaX, -deltaY);
        return;
      }
    }
    host.zoomBy(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016)), local(event));
  };
  // Safari reports cumulative scale from the start of a trackpad pinch.
  const onGesture = (event: Event): void => {
    event.preventDefault();
    if (event.type === 'gestureend') {
      safariScale = null;
      return;
    }
    const gesture = event as MouseEvent & { scale: number };
    if (event.type === 'gesturestart') {
      safariScale = 1;
    } else if (safariScale !== null && gesture.scale > 0) {
      host.zoomBy(gesture.scale / safariScale, local(gesture));
      safariScale = gesture.scale;
    }
  };
  const gestures = mac ? ['gesturestart', 'gesturechange', 'gestureend'] : [];
  for (const name of gestures) el.addEventListener(name, onGesture, { passive: false });

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  el.addEventListener('pointerleave', onLeave);
  el.addEventListener('dblclick', onDouble);
  el.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
    el.removeEventListener('pointerleave', onLeave);
    el.removeEventListener('dblclick', onDouble);
    el.removeEventListener('wheel', onWheel);
    for (const name of gestures) el.removeEventListener(name, onGesture);
  };
}
