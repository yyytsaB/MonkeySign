import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { BossRun } from '../../../ports/inbound/bossFightPort';
import type { BossPose } from './Mascot';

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
