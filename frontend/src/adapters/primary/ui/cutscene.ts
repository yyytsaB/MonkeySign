import { useEffect, useRef, useState } from 'react';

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

/**
 * Escape skips a cutscene (with `anyKey`, every key does). The key is taken before the app sees it: Escape must not
 * also leave the screen under the cutscene, and a number key must not also answer a question.
 */
export function useSkipKeys(onSkip: () => void, anyKey = false) {
  const skip = useRef(onSkip);
  useEffect(() => {
    skip.current = onSkip;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!anyKey && event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      skip.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [anyKey]);
}
