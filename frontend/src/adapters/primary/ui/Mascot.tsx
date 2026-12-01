import { useEffect, useState, type CSSProperties } from 'react';
import type { BossMotion, MonMotion } from './characterMotion';
import { usePrefersReducedMotion } from './useReducedMotion';

/** Mon's poses, as named in the design (one image each in public/media/mascot/). */
export type MascotPose =
  | 'wave'
  | 'sign'
  | 'cheer'
  | 'think'
  | 'thumbs-up'
  | 'worried'
  | 'fierce'
  | 'avatar'
  | 'hanging'
  | 'peek'
  /** Animation frames and the Boss Fight arena (team art, Dec 1): wave's other frame, peek with one eye open. */
  | 'wave-alt'
  | 'peek-open'
  | 'attack'
  | 'hurt';

/** The grumpy turtle boss's poses (one image each in public/media/boss/). */
export type BossPose = 'wave' | 'sign' | 'cheer' | 'think' | 'thumbs-up' | 'worried' | 'fierce' | 'avatar' | 'smirk' | 'laugh' | 'attack' | 'hit';

/**
 * Mon, the salakot-wearing monkey. Decorative only: every mascot message is also written as text. The images are
 * interim cut-outs from the team's sprite sheet (about 260 px each); final exports replace the files, same names.
 */
export function Mascot({ pose = 'wave', size = 96, motion }: { pose?: MascotPose; size?: number; motion?: MonMotion }) {
  return (
    <img
      className="mascot"
      data-pose={pose}
      data-motion={motion && motion !== 'none' ? motion : undefined}
      src={`/media/mascot/${pose}.png`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
    />
  );
}

/** The grumpy turtle boss for Boss Fights. Decorative only: every fight state is also written as text. */
export function BossMascot({
  pose = 'fierce',
  size = 112,
  className,
  motion,
}: {
  pose?: BossPose;
  size?: number;
  className?: string;
  motion?: BossMotion;
}) {
  return (
    <img
      className={className ? `mascot boss-mascot ${className}` : 'mascot boss-mascot'}
      data-boss-pose={pose}
      data-boss-motion={motion && motion !== 'none' ? motion : undefined}
      src={`/media/boss/${pose}.png`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
    />
  );
}

/**
 * Mon waving (the user's mockup, Dec 1): wave and its lined-up second frame alternate every 410 ms with a small bob,
 * eight times (about 3.3 s), ending on the first frame: a greeting, not a loop (WCAG 2.2.2). Both frames are drawn
 * stacked, so the swap never waits for a download; with reduced motion nothing is swapped.
 */
export function WavingMon({ size = 96 }: { size?: number }) {
  const reduce = usePrefersReducedMotion();
  const [alt, setAlt] = useState(false);
  useEffect(() => {
    if (reduce) return;
    let flips = 0;
    const timer = window.setInterval(() => {
      flips += 1;
      setAlt((a) => !a);
      if (flips >= 8) window.clearInterval(timer);
    }, 410);
    return () => window.clearInterval(timer);
  }, [reduce]);
  return (
    <span className={alt ? 'waving-mon is-alt' : 'waving-mon'} style={{ '--mon-size': `${size}px` } as CSSProperties} aria-hidden="true">
      <Mascot pose="wave" size={size} />
      <Mascot pose="wave-alt" size={size} />
    </span>
  );
}

/**
 * Mon covering his eyes before the camera; he peeks through his fingers while the camera's button is hovered or
 * focused (styles.css swaps the two stacked frames: no state, no flicker).
 */
export function PeekMon({ size = 84 }: { size?: number }) {
  return (
    <span className="peek-mon" style={{ '--mon-size': `${size}px` } as CSSProperties} aria-hidden="true">
      <Mascot pose="peek" size={size} />
      <span className="is-open">
        <Mascot pose="peek-open" size={size} />
      </span>
    </span>
  );
}

/**
 * Mon hanging from his vine. On the home page he swings a few times and settles, and jolts again when `jolt` changes
 * (the first unit opened or closed); while a screen loads he keeps swinging (`looping`).
 */
export function HangingMon({ size = 84, looping = false, jolt = 0 }: { size?: number; looping?: boolean; jolt?: number }) {
  return (
    <span
      key={jolt}
      className={`vine-mon${looping ? ' is-looping' : ''}${jolt ? ' is-jolt' : ''}`}
      style={{ '--mon-size': `${size}px` } as CSSProperties}
      aria-hidden="true"
    >
      <img className="vine-img" src="/media/mascot/vine.png" alt="" width={320} height={480} draggable={false} decoding="async" />
      <Mascot pose="hanging" size={size} />
    </span>
  );
}

/** While a screen's code downloads: Mon swings on his vine (still under reduced motion) above the words. */
export function Loading({ label }: { label: string }) {
  return (
    <div className="loading">
      <HangingMon size={110} looping />
      <p>{label}</p>
    </div>
  );
}
