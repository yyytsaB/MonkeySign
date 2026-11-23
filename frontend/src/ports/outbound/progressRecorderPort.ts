import type { ActivityKind, Evidence } from '../../domain/progress/progress';

/**
 * Driven port the lesson, quiz and game services use to read and report progress (implemented by the progress
 * service, which saves it on this device). Nothing here identifies the learner.
 */
export interface ProgressRecorderPort {
  completedLessons(moduleSlug: string): readonly number[];
  isModuleCleared(moduleSlug: string): boolean;
  /** A lesson (or bonus round) finished: unlocks the next and counts for the streak. */
  lessonDone(moduleSlug: string, lessonNumber: number): void;
  /** A Boss Fight won. */
  moduleCleared(moduleSlug: string): void;
  /** A finished quiz, review or game (counts for the streak). */
  activityDone(kind: ActivityKind): void;
  /** A scored answer about one sign (moves its mastery and next review day). */
  signAnswered(signId: string, evidence: Evidence, correct: boolean): void;
  speedrunFinished(lettersSigned: number, relaxed: boolean): void;
  /** The best letters signed in one Speedrun, per timing mode (0 before any). */
  speedrunBest(relaxed: boolean): number;
  /** The Daily Review's signs today: due ones first (oldest due first), then the weakest seen ones, up to 10. */
  reviewQueue(): string[];
}
