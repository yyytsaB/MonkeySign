import { useEffect, useRef, useState, type RefObject } from 'react';

/** A cutscene's beats in order, each with how long it plays (ms). */
export type Timeline<B extends string> = readonly (readonly [B, number])[];

/**
 * Plays a cutscene's beats one after another, then calls `onDone` (the animation pass, Dec 1). Timers, not animation
 * events, move it on: the beats can be stepped with a fake clock, and they still end when CSS motion is off.
 */
export function useBeats<B extends string>(timeline: Timeline<B>, onDone: () => void): B {
  const [beat, setBeat] = useState<B>(timeline[0][0]);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const timers: number[] = [];
    let at = 0;
    timeline.forEach(([name, ms], i) => {
      if (i > 0) timers.push(window.setTimeout(() => setBeat(name), at));
      at += ms;
    });
    timers.push(window.setTimeout(() => done.current(), at));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [timeline]);
  return beat;
}

/** A click that skips a cutscene leaves focus where it was (on the prompt, say), not on the page body. */
export const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

/** Keys that are never a skip: held for a shortcut (a screenshot, say), not pressed to move on (user review, Dec 1). */
const NOT_A_SKIP = new Set(['Shift', 'Control', 'Alt', 'Meta', 'OS', 'AltGraph', 'CapsLock', 'PrintScreen']);

/**
 * Escape skips a cutscene (with `anyKey`, every key but a modifier or Print Screen does). The key is taken before the
 * app sees it: Escape must not also leave the screen under the cutscene, and a number key must not also answer a
 * question.
 */
export function useSkipKeys(onSkip: () => void, anyKey = false) {
  const skip = useRef(onSkip);
  useEffect(() => {
    skip.current = onSkip;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (anyKey ? NOT_A_SKIP.has(event.key) : event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      skip.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [anyKey]);
}

/**
 * A flight onto a target (the emblem onto its node, the trophy onto its stop, a coin into the Barya chip): points
 * along a curve that rises `lift` px before it drops (a quadratic Bézier from the item's centre to the target's),
 * speeding up into the hit; `land` shrinks the item to the target's size on the way.
 */
export function flightKeyframes(from: DOMRect, to: DOMRect, { lift = 160, land = true } = {}): Keyframe[] {
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const scale = land ? to.width / from.width : 1;
  const control = { x: dx * 0.35, y: Math.min(0, dy) - lift };
  return Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    const u = 0.25 * t + 0.75 * t * t; // eases in: the slam is the fastest part
    const x = 2 * (1 - u) * u * control.x + u * u * dx;
    const y = 2 * (1 - u) * u * control.y + u * u * dy;
    const s = 1 + (scale - 1) * u;
    return { transform: `translate(${x}px, ${y}px) rotate(${-14 * Math.sin(Math.PI * u)}deg) scale(${s})` };
  });
}

/**
 * A celebration that waits for the learner (Continue): a modal dialog, so focus moves in and the page behind waits.
 * Focus goes back where it was when it closes, even when one spotlight follows another in the same commit: an opener
 * inside a closing spotlight is ignored, and the real page control is captured once the earlier modal's cleanup has
 * restored focus to it.
 */
export function useModal(dialog: RefObject<HTMLDialogElement | null>) {
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = dialog.current;
    const active = document.activeElement;
    if (
      !opener.current?.isConnected &&
      active instanceof HTMLElement &&
      !d?.contains(active) &&
      !active.closest('dialog.spotlight')
    ) {
      opener.current = active;
    }
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
      if (opener.current?.isConnected) opener.current.focus();
    };
  }, [dialog]);
}
