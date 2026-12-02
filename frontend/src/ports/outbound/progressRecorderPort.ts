import type { ActivityKind, Evidence, LessonStage, StoreItemId } from '../../domain/progress/progress';

/**
 * Driven port the lesson, quiz and game services use to read and report progress (implemented by the progress
 * service, which saves it on this device). Nothing here identifies the learner.
 */
export interface ProgressRecorderPort {
  completedLessons(moduleSlug: string): readonly number[];
  /** A lesson's stage (spec 010): 0 new, 1 learned, 2 practised, 3 mastered. */
  lessonStage(moduleSlug: string, lessonNumber: number): LessonStage;
  /** Practice (2) or Master (3) finished: the stage (never lower), the streak, and Barya (less on a replay). */
  stageDone(moduleSlug: string, lessonNumber: number, stage: 2 | 3): void;
  isModuleCleared(moduleSlug: string): boolean;
  /** A lesson (or bonus round) finished: unlocks the next, counts for the streak and earns Barya. */
  lessonDone(moduleSlug: string, lessonNumber: number): void;
  /** A Boss Fight won (earns Barya; the fight is also reported with activityDone). */
  moduleCleared(moduleSlug: string): void;
  /** Records a Boss Fight outcome for flawless-victory and consecutive-loss badges. */
  bossFightFinished?(outcome: { cleared: boolean; misses: number }): void;
  /** A finished quiz, review or game: counts for the streak and earns Barya (a quiz: per right answer). */
  activityDone(kind: ActivityKind, rightAnswers?: number): void;
  /** A scored answer about one sign (moves its mastery and next review day). */
  signAnswered(signId: string, evidence: Evidence, correct: boolean): void;
  speedrunFinished(lettersSigned: number, relaxed: boolean): void;
  /** The best letters signed in one Speedrun, per timing mode (0 before any). */
  speedrunBest(relaxed: boolean): number;
  /** A finished Alphabet Finale: streak, letter Barya, the first-clear bonus once, and the done mark / best time. */
  alphabetFinaleFinished(run: { signed: number; cueCards: boolean; cleared: boolean; timeMs: number; bestTimeCounts: boolean }): void;
  /** Whether the Alphabet Finale was ever cleared, and the best no-cue-card time in ms (0 before any). */
  alphabetFinale(): { done: boolean; bestMs: number };
  /** The Daily Review's signs today: due ones first (oldest due first), then the weakest seen ones, up to 10. */
  reviewQueue(): string[];
  /** How many of each store item are owned. */
  itemsOwned(): Readonly<Record<StoreItemId, number>>;
  /** Uses up one owned item; false when none is owned. */
  useItem(id: StoreItemId): boolean;
}
