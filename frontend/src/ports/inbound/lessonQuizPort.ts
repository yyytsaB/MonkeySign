import type { FslSignItem } from '../../domain/content/catalog.types';
import type { LessonStep } from '../../domain/lesson/lessonPath';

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
  sign: FslSignItem | null;
  finished: boolean;
}

/** Driving port: lessons and quizzes. Unlocks last for this session only (saving them is M4). */
export interface LessonQuizPort {
  /** Empty for an unknown or filtered-out module. */
  listLessons(moduleSlug: string): LessonSummary[];
  /** Undefined for an unknown or still-locked lesson. */
  startLesson(moduleSlug: string, lessonNumber: number): LessonRun | undefined;
  /** Moves to the next step; after the last one the lesson is finished and the next lesson opens. */
  continueLesson(): LessonRun;
}
