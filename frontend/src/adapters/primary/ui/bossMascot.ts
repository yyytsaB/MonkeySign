import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { BossRun } from '../../../ports/inbound/bossFightPort';
import type { BossPose, MascotPose } from './Mascot';

export type BossReaction = 'idle' | 'hit' | 'taunt' | 'defeated';

export interface BossDisplay {
  pose: BossPose;
  reaction: BossReaction;
  line: string;
}

export interface BossOutcomeLine {
  pose: BossPose;
  line: string;
}

/** Pinoy banter options when the learner beats the turtle boss. */
export const BOSS_WIN_LINES_PINOY: readonly BossOutcomeLine[] = [
  { pose: 'fierce', line: "Hmph. Hindi pa 'to ang huli nating pagtutuos!" },
  { pose: 'thumbs-up', line: "May bitaw ka ah. Oh, sa'yo na yang saging." },
  { pose: 'worried', line: 'Pwede ba makahingi kahit isang saging lang? 八(•᷄ □•᷅   )' },
];

/** Pinoy banter options when the learner runs out of lives against the turtle boss. */
export const BOSS_LOSE_LINES_PINOY: readonly BossOutcomeLine[] = [
  { pose: 'cheer', line: "Haha, 'di mo 'ko matatalo, boi. Kilalanin mo kung sino binabangga mo." },
  { pose: 'cheer', line: "Anong gentle, gentle. Masyado na 'kong malakas para sa mundo ng mga tao." },
  { pose: 'cheer', line: 'GG EZ.' },
  { pose: 'cheer', line: 'Kulang ka pa sa HUSS HUSS HUSS!' },
];

const COPY: Record<
  'intro' | 'cleared' | 'lost' | 'hit' | 'lowHp' | 'miss' | 'timeout' | 'waiting' | 'spell' | 'sign' | 'fierce',
  Record<MascotTone, string>
> = {
  intro: { PINOY: 'Hmph. Handa ka na ba?', CLASSROOM: 'Ready to begin the Boss Fight?' },
  cleared: { PINOY: BOSS_WIN_LINES_PINOY[0].line, CLASSROOM: 'Well done. You cleared the module.' },
  lost: { PINOY: BOSS_LOSE_LINES_PINOY[0].line, CLASSROOM: 'Out of lives. Try the Boss Fight again.' },
  hit: { PINOY: 'Aray! Natamaan mo ako!', CLASSROOM: 'Direct hit.' },
  lowHp: { PINOY: 'Aray! Teka lang, malapit na ako!', CLASSROOM: 'Direct hit. The boss is nearly defeated.' },
  miss: { PINOY: 'Sablay! Ingat sa susunod.', CLASSROOM: 'Missed. Watch the correct sign and continue.' },
  timeout: { PINOY: 'Bagal mo naman! Bawas isang buhay.', CLASSROOM: 'Time expired. Stay focused for the next prompt.' },
  waiting: { PINOY: 'Nasaan na kamay mo? Naghihintay ako.', CLASSROOM: 'Waiting for your hand in view of the camera.' },
  spell: { PINOY: 'Sige nga, i-spell mo.', CLASSROOM: 'Spell the word to deal damage.' },
  sign: { PINOY: 'Ipakita mo sa camera ang sign.', CLASSROOM: 'Sign this prompt to the camera.' },
  fierce: { PINOY: 'Game na! Ipakita mo ang kaya mo.', CLASSROOM: 'The Boss Fight has started.' },
};

const pickOption = <T,>(items: readonly T[], roll: number): T => items[((roll % items.length) + items.length) % items.length];

/** Maps the current Boss Fight run and camera state to the grumpy turtle boss's pose, animation cue, and line. */
export function bossDisplayFor(
  run: BossRun | null,
  tone: MascotTone,
  options: { signing?: boolean; waiting?: boolean; outcomeRoll?: number } = {},
): BossDisplay {
  const roll = options.outcomeRoll ?? 0;
  if (!run) {
    return { pose: 'wave', reaction: 'idle', line: COPY.intro[tone] };
  }
  if (run.outcome === 'CLEARED') {
    if (tone === 'PINOY') {
      const picked = pickOption(BOSS_WIN_LINES_PINOY, roll);
      return { pose: picked.pose, reaction: 'defeated', line: picked.line };
    }
    return { pose: 'thumbs-up', reaction: 'defeated', line: COPY.cleared[tone] };
  }
  if (run.outcome === 'LOST') {
    if (tone === 'PINOY') {
      const picked = pickOption(BOSS_LOSE_LINES_PINOY, roll);
      return { pose: picked.pose, reaction: 'taunt', line: picked.line };
    }
    return { pose: 'cheer', reaction: 'taunt', line: COPY.lost[tone] };
  }
  if (run.last?.correct) {
    return { pose: 'worried', reaction: 'hit', line: run.hp <= 30 ? COPY.lowHp[tone] : COPY.hit[tone] };
  }
  if (run.last && !run.last.correct) {
    return { pose: 'cheer', reaction: 'taunt', line: run.last.timedOut ? COPY.timeout[tone] : COPY.miss[tone] };
  }
  if (options.waiting) {
    return { pose: 'think', reaction: 'idle', line: COPY.waiting[tone] };
  }
  if (run.prompt?.kind === 'SPELL_WORD') {
    return { pose: 'think', reaction: 'idle', line: COPY.spell[tone] };
  }
  if (options.signing) {
    return { pose: 'sign', reaction: 'idle', line: COPY.sign[tone] };
  }
  return { pose: 'fierce', reaction: 'idle', line: COPY.fierce[tone] };
}

/**
 * The arena's beats (the user's Pagong at Matsing mockup, Dec 1): SETTLED between answers; a hit or a miss plays for
 * about half a second; after a miss the turtle may GLOAT; while waiting for an answer he may SMIRK or LAUGH once.
 */
export type ArenaBeat = 'SETTLED' | 'BOSS_HIT' | 'PLAYER_HIT' | 'GLOAT' | 'SMIRK' | 'LAUGH';
export type MonMotion = 'breathe' | 'lunge' | 'hurt' | 'hop' | 'droop';
export type BossMotion = 'breathe' | 'shiver' | 'smirk' | 'laugh' | 'hit' | 'lunge' | 'wobble';

export interface ArenaState {
  mon: MascotPose;
  monMotion: MonMotion;
  boss: BossPose;
  bossMotion: BossMotion;
  /** The comic damage number over the turtle during a hit ("-10", "-20!" when doubled); decoration only. */
  damage: string | null;
}

/** The turtle's waiting taunts (Pinoy tone only; draft copy for the team to edit). */
export const BOSS_IDLE_TAUNTS_PINOY: Record<'SMIRK' | 'LAUGH', string> = {
  SMIRK: 'Hehe… kinakabahan ka na ba?',
  LAUGH: 'Bwahaha! Ang tagal mo namang sumagot!',
};

/**
 * What Mon and the turtle show in the arena. Settled, the turtle keeps the pose bossDisplayFor gives him (worried
 * after a hit, cheering after a miss), so the fight's states stay the same; the beats only play over them.
 * Classroom Mode never gloats, smirks or laughs.
 */
export function arenaFor(run: BossRun | null, tone: MascotTone, beat: ArenaBeat, display: BossDisplay): ArenaState {
  const calm = tone === 'CLASSROOM' && (beat === 'GLOAT' || beat === 'SMIRK' || beat === 'LAUGH');
  const b: ArenaBeat = calm ? 'SETTLED' : beat;
  const ready = { mon: 'fierce' as const, monMotion: 'breathe' as const, damage: null };
  if (run?.outcome === 'CLEARED' && b === 'SETTLED') return { mon: 'cheer', monMotion: 'hop', boss: display.pose, bossMotion: 'wobble', damage: null };
  if (run?.outcome === 'LOST' && b === 'SETTLED')
    return tone === 'PINOY'
      ? { mon: 'worried', monMotion: 'droop', boss: 'laugh', bossMotion: 'laugh', damage: null }
      : { mon: 'worried', monMotion: 'droop', boss: display.pose, bossMotion: 'breathe', damage: null };
  if (b === 'BOSS_HIT' && run) return { mon: 'attack', monMotion: 'lunge', boss: 'hit', bossMotion: 'hit', damage: `-${run.damage}${run.damage > 10 ? '!' : ''}` };
  if (b === 'PLAYER_HIT') return { mon: 'hurt', monMotion: 'hurt', boss: 'attack', bossMotion: 'lunge', damage: null };
  if (b === 'GLOAT' || b === 'LAUGH') return { ...ready, boss: 'laugh', bossMotion: 'laugh' };
  if (b === 'SMIRK') return { ...ready, boss: 'smirk', bossMotion: 'smirk' };
  const lowHp = run !== null && run.outcome === 'FIGHTING' && run.hp <= 30 && display.pose !== 'cheer';
  return lowHp ? { ...ready, boss: 'worried', bossMotion: 'shiver' } : { ...ready, boss: display.pose, bossMotion: 'breathe' };
}
