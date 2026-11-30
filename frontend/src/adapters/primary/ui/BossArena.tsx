import { useEffect, useRef, useState } from 'react';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { BossRun } from '../../../ports/inbound/bossFightPort';
import { arenaFor, BOSS_IDLE_TAUNTS_PINOY, type ArenaBeat, type BossDisplay } from './bossMascot';
import { BossMascot, Mascot } from './Mascot';
import { usePrefersReducedMotion } from './useReducedMotion';

/** How long each beat plays before the fighters settle (the mockup's timings). */
const HIT_MS = 620;
const HURT_MS = 560;
const GLOAT_MS = 900;
const TAUNT_AFTER_MS = 6000;
const TAUNT_MS: Record<'SMIRK' | 'LAUGH', number> = { SMIRK: 1700, LAUGH: 1800 };

export interface BossArenaProps {
  run: BossRun;
  tone: MascotTone;
  /** The turtle's settled pose and line (bossDisplayFor). */
  display: BossDisplay;
  /** Prompts answered so far: a new answer plays its beat. */
  answered: number;
  /** A prompt signed to the camera: the arena stays calm (no waiting taunt) so it never distracts from the hand. */
  signing: boolean;
}

/** Mon's golden signing bolt and the turtle's banana-leaf slash: decoration drawn in SVG. */
const Bolt = ({ boosted }: { boosted: boolean }) => (
  <svg className={boosted ? 'fx-bolt is-boosted' : 'fx-bolt'} viewBox="0 0 64 64" aria-hidden="true">
    <path d="M32 2l7 18 19-5-12 15 14 13-19 1 1 19-10-16-10 16 1-19-19-1 14-13L6 15l19 5z" fill="#ffd84a" stroke="#3b1c0e" strokeWidth="3" strokeLinejoin="round" />
    <circle cx="32" cy="33" r="7" fill="#fff8c8" />
  </svg>
);
const Slash = () => (
  <svg className="fx-slash" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M6 44C18 14 46 6 60 10 46 18 30 34 22 56 18 50 12 46 6 44z" fill="#5bb04a" stroke="#1f4d1a" strokeWidth="3" strokeLinejoin="round" />
    <path d="M14 46C26 30 40 20 54 14" fill="none" stroke="#1f4d1a" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

/**
 * The Boss Fight arena (the user's "Pagong at Matsing" mockup, Dec 1): Mon and the grumpy turtle face off on the
 * riverbank above the prompt. A right answer: Mon's signing strike, the turtle recoils, the damage number rises. A
 * miss: the turtle's banana-leaf swipe, Mon recoils (in the Pinoy tone the turtle then laughs). Waiting on a prompt the
 * turtle smirks or laughs once (Pinoy tone only). Decoration: every fight state is written as text elsewhere; with
 * reduced motion the fighters simply show their settled poses.
 */
export function BossArena({ run, tone, display, answered, signing }: BossArenaProps) {
  const reduce = usePrefersReducedMotion();
  const [beat, setBeat] = useState<ArenaBeat>('SETTLED');
  // The fight's state for the timers below, without restarting them on every timer tick.
  const latest = useRef({ run, tone, reduce });
  useEffect(() => {
    latest.current = { run, tone, reduce };
  });

  // An answer plays its beat, then the fighters settle.
  const seen = useRef(answered);
  useEffect(() => {
    if (answered === seen.current) return;
    seen.current = answered;
    const now = latest.current;
    if (now.reduce || !now.run.last) {
      setBeat('SETTLED');
      return;
    }
    const timers: number[] = [];
    if (now.run.last.correct) {
      setBeat('BOSS_HIT');
      timers.push(window.setTimeout(() => setBeat('SETTLED'), HIT_MS));
    } else {
      setBeat('PLAYER_HIT');
      const gloat = now.tone === 'PINOY' && now.run.outcome === 'FIGHTING';
      timers.push(window.setTimeout(() => setBeat(gloat ? 'GLOAT' : 'SETTLED'), HURT_MS));
      if (gloat) timers.push(window.setTimeout(() => setBeat('SETTLED'), HURT_MS + GLOAT_MS));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [answered]);

  // Waiting on a prompt: one smirk or laugh (alternating by prompt), never while signing or in Classroom Mode.
  const fighting = run.outcome === 'FIGHTING';
  useEffect(() => {
    if (reduce || tone !== 'PINOY' || !fighting || signing) return;
    const kind: 'SMIRK' | 'LAUGH' = answered % 2 === 0 ? 'SMIRK' : 'LAUGH';
    let back = 0;
    const start = window.setTimeout(() => {
      if (latest.current.run.hp <= 30) return; // low on HP he is too worried to taunt
      setBeat(kind);
      back = window.setTimeout(() => setBeat('SETTLED'), TAUNT_MS[kind]);
    }, TAUNT_AFTER_MS);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(back);
    };
  }, [answered, reduce, tone, fighting, signing]);

  const state = arenaFor(run, tone, beat, display);
  const taunting = tone === 'PINOY' && (beat === 'SMIRK' || beat === 'LAUGH');
  const line = taunting ? BOSS_IDLE_TAUNTS_PINOY[beat] : display.line;
  const boosted = run.boosters.includes('PAMATO');
  return (
    <div className={`boss-arena is-${beat.toLowerCase().replace('_', '-')}`}>
      <img className="arena-bg" src="/media/boss/arena-bg.webp" alt="" aria-hidden="true" width={1600} height={900} draggable={false} />
      <span className="arena-flash" aria-hidden="true" />
      <p key={line} className="arena-bubble">
        <span className="visually-hidden">Boss: </span>
        {line}
      </p>
      {/* Keyed by answer and beat: the same motion twice in a row still replays. */}
      <span key={`mon-${answered}-${beat}`} className={`fighter fighter-mon is-${state.monMotion}`}>
        <Mascot pose={state.mon} size={132} />
      </span>
      <span key={`boss-${answered}-${beat}`} className={`fighter fighter-boss boss-sprite is-${state.bossMotion}`}>
        <BossMascot pose={state.boss} size={132} />
      </span>
      {beat === 'BOSS_HIT' && (
        <>
          <Bolt boosted={boosted} />
          {state.damage && (
            <span className={boosted ? 'fx-damage is-crit' : 'fx-damage'} aria-hidden="true">
              {state.damage}
            </span>
          )}
        </>
      )}
      {beat === 'PLAYER_HIT' && <Slash />}
      {/* The beat poses load with the arena, so the first swap never flickers. */}
      <span className="arena-preload" hidden>
        {(['attack', 'hurt', 'cheer', 'worried'] as const).map((p) => (
          <img key={`m-${p}`} src={`/media/mascot/${p}.png`} alt="" />
        ))}
        {(['attack', 'hit', 'laugh', 'smirk', 'worried', 'cheer'] as const).map((p) => (
          <img key={`b-${p}`} src={`/media/boss/${p}.png`} alt="" />
        ))}
      </span>
    </div>
  );
}
