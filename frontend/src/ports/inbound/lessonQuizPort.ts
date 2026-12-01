import type { FslSignItem } from '../../domain/content/catalog.types';
import type { SituationalPrompt } from '../../domain/lesson/lessonContent';
import type { MascotEvent, MascotTone } from '../../domain/lesson/mascotLines';
import type { LessonStep } from '../../domain/lesson/lessonSteps';
import type { LessonStage } from '../../domain/progress/progress';

/** One lesson on a module's path, as the path screen shows it. */
export interface LessonSummary {
  number: number;
  /** Signs taught, or for the bonus round, words to spell. */
  signCount: number;
  /** The taught signs' ids, in lesson order (empty for the bonus round, which spells words). */
  signIds: readonly string[];
  /** The fingerspelling bonus round after an alphabet module's last lesson. */
  bonus: boolean;
  /** Lesson 1, or the lesson after a completed one. */
  available: boolean;
  completed: boolean;
  /** How far it went (spec 010): 0 new, 1 learned, 2 practised, 3 mastered. A bonus round has Learn only (0 or 1). */
  stage: LessonStage;
}

/** The current screen of a running lesson; `finished` once every step is done (step and sign are then null). */
export interface LessonRun {
  moduleSlug: string;
  lessonNumber: number;
  /** This run is the module's bonus spelling round. */
  bonus: boolean;
  /**
   * Which of the lesson's stages this run is (spec 010): 1 Learn, 2 Practice (no introductions, every sign signed),
   * 3 Master (no hints, look-alike choices, hearts and a clock).
   */
  stage: 1 | 2 | 3;
  stepIndex: number;
  stepCount: number;
  step: LessonStep | null;
  /**
   * The sign this step introduces or asks about; on a spelling step, the letter to sign next (null once the
   * word is spelled, and for matching pairs).
   */
  sign: FslSignItem | null;
  /**
   * A choice's options in display order, a match's signs in left-column order, or a spelling step's letter
   * tiles; empty for introductions.
   */
  options: readonly FslSignItem[];
  /** A scenario step's prompt, in both tones (null elsewhere). */
  situation: SituationalPrompt | null;
  /** Spelling progress (null on other steps); any wrong tile costs the word its point. */
  spell: {
    spelledCount: number;
    mistakes: number;
    lastTry: { letterId: string; correct: boolean } | null;
  } | null;
  /** The learner's first answer to a choice, or how a completed match went; null until then. */
  answer: { choiceId: string; correct: boolean } | null;
  /** Matching-pairs progress (null on other steps); any wrong try costs the step its point. */
  match: {
    matchedIds: readonly string[];
    mistakes: number;
    lastTry: { leftId: string; rightId: string; correct: boolean } | null;
  } | null;
  /**
   * Correct first answers so far, out of every exercise in the lesson (prototype content); how many "sign it"
   * steps were answered by a camera match, by card pick instead of the camera, or after Show me; and how many
   * first answers were wrong (each was asked again until answered right).
   */
  score: { correct: number; total: number; cameraMatches: number; cardPicks: number; shownReferences: number; retried: number };
  /** This step asks a missed exercise again (retries do not change the score). */
  isRetry: boolean;
  /** A step before this one can be shown again (not on the first step, the summary, or in Master). */
  canGoBack: boolean;
  /** Master's hearts (null in Learn and Practice): a mistake or a time-out costs one; none left ends the run. */
  hearts: { left: number; max: number } | null;
  /**
   * Master's time left on this step (null elsewhere, in Relaxed timing, and once the step is answered): 10 s to pick,
   * 15 s to sign to the camera. Read with tickLesson.
   */
  remainingMs: number | null;
  /** The clock waits (setLessonTimerPaused), e.g. until the camera sees a hand. */
  timerPaused: boolean;
  /** This step's time ran out (it counts as a wrong answer). */
  timedOut: boolean;
  /** Master ended early: no hearts left (`finished` is then true; the stage is not reached). */
  outOfHearts: boolean;
  /** On a "sign it" step: whether it became a card pick, and whether Show me was used (null elsewhere). */
  signIt: { cardPick: boolean; shownReference: boolean } | null;
  /** An unanswered scenario whose answer sign the camera can score: it may be signed (recordCameraMatch) instead of picked. */
  cameraAnswer: boolean;
  finished: boolean;
}

/** The current question of a module quiz; `finished` (question and sign null) once all are answered. */
export interface QuizRun {
  moduleSlug: string;
  /** 0-based question index, and how many questions this quiz has (up to 8: one per sign of the lessons done). */
  index: number;
  count: number;
  question: LessonStep | null;
  /** The sign the question asks about. */
  sign: FslSignItem | null;
  /** Card-pick options in display order. */
  options: readonly FslSignItem[];
  /** A scenario question's prompt, in both tones (null elsewhere). */
  situation: SituationalPrompt | null;
  /** The first answer to this question (it stands); null until answered. */
  answer: { choiceId: string; correct: boolean } | null;
  /**
   * An unanswered scenario whose answer sign the camera can score: a camera match answers it with that sign's id
   * (answerQuiz), as signing it is the correct answer.
   */
  cameraAnswer: boolean;
  finished: boolean;
  /** Once finished: the score and the signs missed, in question order (prototype quiz, not a verified FSL result). */
  result: { correct: number; total: number; missed: readonly FslSignItem[] } | null;
}

/** Driving port: lessons and quizzes. Unlocks are read from and reported to the progress recorder. */
export interface LessonQuizPort {
  /** Empty for an unknown or filtered-out module. */
  listLessons(moduleSlug: string): LessonSummary[];
  /** Every lesson of every alphabet module is done (bonus rounds not needed); false when there is no alphabet module. */
  alphabetLessonsDone(): boolean;
  /**
   * Starts the lesson's next stage (spec 010): Learn while it is new, Practice once learned, Master once practised (and
   * again once mastered); a bonus round is always Learn. `relaxed`: Master without its clock.
   * Undefined for an unknown or still-locked lesson.
   */
  startLesson(moduleSlug: string, lessonNumber: number, options?: { relaxed?: boolean }): LessonRun | undefined;
  /** Answers the current multiple-choice step by sign id; only the first answer counts. Throws NOT_A_CHOICE elsewhere. */
  answerStep(choiceId: string): LessonRun;
  /** "Sign it": reveal the hidden reference; the summary counts it. Throws NOT_A_SIGN_IT elsewhere, NO_HINTS in Master. */
  showReference(): LessonRun;
  /** Reads Master's clock (call a few times a second): a step whose time ran out is answered wrong. */
  tickLesson(): LessonRun;
  /** Stops or restarts Master's clock (while the camera cannot see a hand, or a dialog is open). */
  setLessonTimerPaused(paused: boolean): LessonRun;
  /**
   * "Sign it": the camera matched the asked sign (the practice screen checks it with PracticeSessionPort), so the
   * step is answered correctly; on a spelling step, the camera signed the next letter (as spellLetter); on a
   * scenario whose answer the camera can score (cameraAnswer), the scenario is answered correctly.
   * Throws NOT_A_SIGN_IT elsewhere, CARD_PICK_CHOSEN after useCardPick.
   */
  recordCameraMatch(): LessonRun;
  /** "Sign it" without a camera: the step becomes a scored picture card pick (answerStep). Throws NOT_A_SIGN_IT elsewhere. */
  useCardPick(): LessonRun;
  /** Tries one pair on a matching-pairs step (sign ids; a pair is right when they are equal). Throws NOT_A_MATCH elsewhere. */
  matchPair(leftId: string, rightId: string): LessonRun;
  /** Picks the next letter tile on a spelling step (a sign id). Throws NOT_A_SPELL_WORD elsewhere. */
  spellLetter(letterId: string): LessonRun;
  /** A module's quiz opens once one of its lessons is done. */
  isQuizAvailable(moduleSlug: string): boolean;
  /** Draws a new quiz (so Retry is starting again); undefined while it is not available. */
  startQuiz(moduleSlug: string): QuizRun | undefined;
  /** Answers the current question by sign id (`byCamera`: a camera match, saved as camera evidence); only the first answer counts. Throws NOT_A_QUESTION once finished. */
  answerQuiz(choiceId: string, byCamera?: boolean): QuizRun;
  /** Moves to the next question (answer first: ANSWER_REQUIRED). */
  continueQuiz(): QuizRun;
  /** The mascot's line (draft copy) for an event, in Pinoy or Classroom tone. */
  mascotLine(event: MascotEvent, tone: MascotTone): string;
  /** Shows the step before this one, as it was answered (answered exercises stay locked). */
  backLesson(): LessonRun;
  /**
   * Moves to the next step (an exercise must be answered first: ANSWER_REQUIRED). A wrong answer adds a retry at
   * the end, so the lesson finishes, and the next lesson opens, only once every exercise has been answered right.
   */
  continueLesson(): LessonRun;
}
