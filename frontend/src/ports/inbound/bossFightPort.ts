import type { FslSignItem } from '../../domain/content/catalog.types';
import type { BossFightOutcome } from '../../domain/lesson/bossFight';
import type { SituationalPrompt } from '../../domain/lesson/lessonContent';
import type { LessonStep } from '../../domain/lesson/lessonSteps';

/** A Boss Fight prompt: a card-pick question (scenario, picture or meaning), a sign to sign to the camera, or a word to fingerspell. */
export type BossPrompt = Extract<LessonStep, { kind: 'SITUATION' | 'PICK_SIGN' | 'PICK_MEANING' | 'SIGN_IT' | 'SPELL_WORD' }>;

/** The current state of a module's Boss Fight (prototype content; nothing is saved until M4). */
export interface BossRun {
  moduleSlug: string;
  /** The prompt to answer now; null once the fight is over. */
  prompt: BossPrompt | null;
  /** The sign a choice prompt asks about (null for spelling and once over). */
  sign: FslSignItem | null;
  /** Card-pick options, or for spelling the letter tiles. */
  options: readonly FslSignItem[];
  situation: SituationalPrompt | null;
  /** Spelling prompts: the letters signed so far. */
  spelled: string;
  /**
   * The prompt can be answered by signing its sign to the camera (answerBoss with that sign's id): a "sign it" prompt
   * (its options are the no-camera card pick), or a scenario whose answer sign the camera can score.
   */
  cameraAnswer: boolean;
  hp: number;
  maxHp: number;
  lives: number;
  maxLives: number;
  hits: number;
  misses: number;
  /** The last answered prompt: right, wrong (with the right sign) or timed out. */
  last: { correct: boolean; timedOut: boolean; answer: FslSignItem | null } | null;
  relaxed: boolean;
  /** Time left on this prompt (20 s to sign it to the camera, 10 s otherwise); null in Relaxed timing (no timer). */
  remainingMs: number | null;
  timerPaused: boolean;
  outcome: BossFightOutcome;
}

/** Driving port for the end-of-module Boss Fight. Time is read from the clock the composition root injects. */
export interface BossFightPort {
  /** True once every lesson of the module is done this session (the bonus round is optional). */
  isBossFightAvailable(moduleSlug: string): boolean;
  /** A new fight with freshly drawn prompts; undefined while locked. */
  startBossFight(moduleSlug: string, options: { relaxed: boolean }): BossRun | undefined;
  /** Answers a choice prompt by sign id (a camera match passes the asked sign). Throws NOT_A_CHOICE on a spelling prompt. */
  answerBoss(choiceId: string): BossRun;
  /** Spells the next letter (a tile or the camera): a wrong letter is a miss; the finished word is a hit. Throws NOT_A_SPELL_WORD elsewhere. */
  spellBossLetter(letterId: string): BossRun;
  /** Reads the clock: a prompt left unanswered past its time (10 s, or 20 s to sign it) costs a life. */
  tickBoss(): BossRun;
  /** Pauses this prompt's timer while a camera answer cannot see a ready hand, and resumes it. */
  setBossTimerPaused(paused: boolean): BossRun;
}
