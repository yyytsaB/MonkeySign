/**
 * The end-of-module Boss Fight rules: the boss has 100 HP and each correct answer deals 10; the learner has 3 lives
 * and a wrong answer or a time-out costs one. Prompts are opaque here and repeat if the boss outlasts them; the
 * 10 s timer lives with the caller (it reports a time-out).
 */
export type BossFightOutcome = 'FIGHTING' | 'CLEARED' | 'LOST';

export interface BossFightState<P> {
  prompts: readonly P[];
  /** Prompts answered so far (the current one is `prompts[answered % prompts.length]`). */
  answered: number;
  hp: number;
  lives: number;
  hits: number;
  misses: number;
  outcome: BossFightOutcome;
}

export const BOSS_HP = 100;
export const DAMAGE = 10;
export const LIVES = 3;

export function startBossFight<P>(prompts: readonly P[]): BossFightState<P> {
  if (prompts.length === 0) throw new RangeError('INVALID_BOSS_FIGHT');
  return { prompts, answered: 0, hp: BOSS_HP, lives: LIVES, hits: 0, misses: 0, outcome: 'FIGHTING' };
}

export function advanceBossFight<P>(s: BossFightState<P>, input: { correct: boolean } | { timedOut: true }): BossFightState<P> {
  if (s.outcome !== 'FIGHTING') return s;
  const answered = s.answered + 1;
  if ('correct' in input && input.correct) {
    const hp = Math.max(0, s.hp - DAMAGE);
    return { ...s, answered, hp, hits: s.hits + 1, outcome: hp === 0 ? 'CLEARED' : 'FIGHTING' };
  }
  const lives = s.lives - 1;
  return { ...s, answered, lives, misses: s.misses + 1, outcome: lives === 0 ? 'LOST' : 'FIGHTING' };
}

/** The prompt to answer now; null once the fight is over. */
export const currentPrompt = <P,>(s: BossFightState<P>): P | null =>
  s.outcome === 'FIGHTING' ? s.prompts[s.answered % s.prompts.length] : null;
