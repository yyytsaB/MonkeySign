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
  /** The sign this step introduces or asks about. */
  sign: FslSignItem | null;
  /** An exercise's choices, in display order; empty for introductions. */
  options: readonly FslSignItem[];
  /** The learner's first answer to this exercise, or null until they answer. */
  answer: { choiceId: string; correct: boolean } | null;
  /** Correct first answers so far, out of every exercise in the lesson (prototype content). */
  score: { correct: number; total: number };
  finished: boolean;
}

/** Driving port: lessons and quizzes. Unlocks last for this session only (saving them is M4). */
export interface LessonQuizPort {
  /** Empty for an unknown or filtered-out module. */
  listLessons(moduleSlug: string): LessonSummary[];
  /** Undefined for an unknown or still-locked lesson. */
  startLesson(moduleSlug: string, lessonNumber: number): LessonRun | undefined;
  /** Answers the current exercise by sign id; only the first answer counts. Throws NOT_AN_EXERCISE on an introduction. */
  answerStep(choiceId: string): LessonRun;
  /**
   * Moves to the next step (an exercise must be answered first: ANSWER_REQUIRED); after the last one the
   * lesson is finished and the next lesson opens.
   */
  continueLesson(): LessonRun;
}
