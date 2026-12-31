// Moving between phases: stepping, the eased slide from one to the next, playback and brief mode.

import { batch } from '@preact/signals';
import { phaseIndex } from '@talcmap/core';
import { board } from './board.js';
import { brief, phaseId, playing, reducedMotion, selection, tween } from './ui.js';

let frame = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let kick: ReturnType<typeof setTimeout> | null = null;
let run = 0;

const raf = (fn: (now: number) => void): number =>
  typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(fn)
    : Number(setTimeout(() => fn(Date.now()), 16));
const caf = (id: number): void => {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
  else clearTimeout(id);
};
const now = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());

/** Index of the phase showing. */
export function currentPhaseIndex(): number {
  return Math.max(0, phaseIndex(board.value, phaseId.value));
}

/**
 * Shows a phase, given by id or by its place in the order. Units slide there unless `animate` is
 * false or the user asked the system for reduced motion.
 */
export function goPhase(target: string | number, animate = true): void {
  const phases = board.value.phases;
  const index =
    typeof target === 'number'
      ? Math.max(0, Math.min(phases.length - 1, target))
      : phaseIndex(board.value, target);
  const next = phases[index];
  if (!next) return;
  const from = phaseId.value;
  if (next.id === from && !tween.value) return;
  caf(frame);
  const id = ++run;
  if (!animate || reducedMotion() || next.id === from || phaseIndex(board.value, from) < 0) {
    batch(() => {
      phaseId.value = next.id;
      tween.value = null;
    });
    return;
  }
  const started = now();
  const duration = brief.value ? 1100 : 750;
  batch(() => {
    phaseId.value = next.id;
    tween.value = { from, t: 0 };
  });
  const step = (): void => {
    if (id !== run) return;
    const t = Math.min(1, (now() - started) / duration);
    tween.value = t < 1 ? { from, t } : null;
    if (t < 1) frame = raf(step);
  };
  frame = raf(step);
}

/** Steps forward (1) or back (-1) one phase. */
export function stepPhase(by: number, animate = true): void {
  goPhase(currentPhaseIndex() + by, animate);
}

function stopTimers(): void {
  if (timer !== null) clearInterval(timer);
  if (kick !== null) clearTimeout(kick);
  timer = null;
  kick = null;
}

/** Starts or stops playing through the phases. With no argument, toggles. */
export function play(on: boolean = !playing.value): void {
  stopTimers();
  playing.value = on;
  if (!on) return;
  const last = (): number => board.value.phases.length - 1;
  if (currentPhaseIndex() >= last()) goPhase(0, false);
  timer = setInterval(
    () => {
      if (currentPhaseIndex() >= last()) play(false);
      else stepPhase(1);
    },
    brief.value ? 5200 : 2600,
  );
  if (!brief.value) {
    kick = setTimeout(() => {
      if (playing.value && currentPhaseIndex() < last()) stepPhase(1);
    }, 350);
  }
}

/** Enters or leaves brief mode. Entering clears the selection and starts playback. */
export function setBrief(on: boolean): void {
  if (brief.value === on) return;
  batch(() => {
    brief.value = on;
    if (on) selection.value = [];
  });
  play(on);
}
