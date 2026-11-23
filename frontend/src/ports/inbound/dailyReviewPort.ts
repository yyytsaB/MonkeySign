import type { QuizRun } from './lessonQuizPort';

/** The current Daily Review question: a module quiz run without a module (signs come from any module). */
export type ReviewRun = Omit<QuizRun, 'moduleSlug'>;

/** Driving port: the Daily Review of due and weak signs (up to 10 card picks, or the camera where it can score). */
export interface DailyReviewPort {
  /** True once a sign has been answered at least once (signs not met in a lesson are never reviewed). */
  isDailyReviewAvailable(): boolean;
  /** A new review of today's queue; undefined when there is nothing to review. */
  startDailyReview(): ReviewRun | undefined;
  /** Answers by sign id (a camera match passes the asked sign); only the first answer counts. Throws NOT_A_QUESTION once finished. */
  answerDailyReview(choiceId: string): ReviewRun;
  /** Moves to the next question (answer first: ANSWER_REQUIRED); finishing counts for the streak. */
  continueDailyReview(): ReviewRun;
}
