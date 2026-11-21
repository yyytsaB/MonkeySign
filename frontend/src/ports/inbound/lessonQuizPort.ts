import type { FslSignItem } from '../../domain/content/catalog.types';
import type { LessonStep } from '../../domain/lesson/lessonSteps';

/** One lesson on a module's path, as the path screen shows it. */
export interface LessonSummary {
  number: number;
  signCount: number;
  /** Lesson 1, or the lesson after one completed this session. */
  available: boolean;
  completed: boolean;
}

/** The current screen of a running lesson; `finished` once every step is done (step and sign are then null). */
export interface LessonRun {
  moduleSlug: string;
  lessonNumber: number;
  stepIndex: number;
  stepCount: number;
  step: LessonStep | null;
  /** The sign this step introduces or asks about (null for matching pairs). */
  sign: FslSignItem | null;
  /** A choice's options in display order, or a match's signs in left-column order; empty for introductions. */
  options: readonly FslSignItem[];
  /** The learner's first answer to a choice, or how a completed match went; null until then. */
  answer: { choiceId: string; correct: boolean } | null;
  /** Matching-pairs progress (null on other steps); any wrong try costs the step its point. */
  match: {
    matchedIds: readonly string[];
    mistakes: number;
    lastTry: { leftId: string; rightId: string; correct: boolean } | null;
  } | null;
  /**
   * Correct first answers so far, out of every exercise in the lesson (prototype content), and how many
   * "sign it" steps were answered by card pick instead of the camera, or after Show me, and how many first
   * answers were wrong (each was asked again until answered right).
   */
  score: { correct: number; total: number; cardPicks: number; shownReferences: number; retried: number };
  /** This step asks a missed exercise again (retries do not change the score). */
  isRetry: boolean;
  /** A step before this one can be shown again (not on the first step or the summary). */
  canGoBack: boolean;
  /** On a "sign it" step: whether it became a card pick, and whether Show me was used (null elsewhere). */
  signIt: { cardPick: boolean; shownReference: boolean } | null;
  finished: boolean;
}

/** Driving port: lessons and quizzes. Unlocks last for this session only (saving them is M4). */
export interface LessonQuizPort {
  /** Empty for an unknown or filtered-out module. */
  listLessons(moduleSlug: string): LessonSummary[];
  /** Undefined for an unknown or still-locked lesson. */
  startLesson(moduleSlug: string, lessonNumber: number): LessonRun | undefined;
  /** Answers the current multiple-choice step by sign id; only the first answer counts. Throws NOT_A_CHOICE elsewhere. */
  answerStep(choiceId: string): LessonRun;
  /** "Sign it": reveal the hidden reference; the summary counts it. Throws NOT_A_SIGN_IT elsewhere. */
  showReference(): LessonRun;
  /**
   * "Sign it": the camera matched the asked sign (the practice screen checks it with PracticeSessionPort), so the
   * step is answered correctly. Throws NOT_A_SIGN_IT elsewhere, CARD_PICK_CHOSEN after useCardPick.
   */
  recordCameraMatch(): LessonRun;
  /** "Sign it" without a camera: the step becomes a scored picture card pick (answerStep). Throws NOT_A_SIGN_IT elsewhere. */
  useCardPick(): LessonRun;
  /** Tries one pair on a matching-pairs step (sign ids; a pair is right when they are equal). Throws NOT_A_MATCH elsewhere. */
  matchPair(leftId: string, rightId: string): LessonRun;
  /** Shows the step before this one, as it was answered (answered exercises stay locked). */
  backLesson(): LessonRun;
  /**
   * Moves to the next step (an exercise must be answered first: ANSWER_REQUIRED). A wrong answer adds a retry at
   * the end, so the lesson finishes, and the next lesson opens, only once every exercise has been answered right.
   */
  continueLesson(): LessonRun;
}
