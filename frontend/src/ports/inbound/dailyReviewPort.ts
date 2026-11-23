import type { QuizRun } from './lessonQuizPort';
import type { FslSignItem } from '../../domain/content/catalog.types';

/**
 * The current Daily Review question: a module quiz run without a module (signs come from any module), plus the sign
 * the review's camera is opened on (its first camera-scorable sign; null when the camera cannot score any).
 */
export type ReviewRun = Omit<QuizRun, 'moduleSlug'> & { cameraSign?: FslSignItem | null };

/**
 * Driving port: the Daily Review of due and weak signs, up to 10: card picks, scenarios (camera where it can score),
 * and "sign it" from memory for about half of the camera-scorable signs (their options are the no-camera card pick).
 */
export interface DailyReviewPort {
  /** True once a sign has been answered at least once (signs not met in a lesson are never reviewed). */
  isDailyReviewAvailable(): boolean;
  /** A new review of today's queue; undefined when there is nothing to review. */
  startDailyReview(): ReviewRun | undefined;
  /**
   * Answers by sign id; only the first answer counts. A camera match passes the asked sign with `byCamera` (saved
   * as camera evidence). Throws NOT_A_QUESTION once finished.
   */
  answerDailyReview(choiceId: string, byCamera?: boolean): ReviewRun;
  /** Moves to the next question (answer first: ANSWER_REQUIRED); finishing counts for the streak. */
  continueDailyReview(): ReviewRun;
}
