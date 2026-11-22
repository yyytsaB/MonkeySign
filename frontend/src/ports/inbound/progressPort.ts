import type { ProgressSummary } from '../../domain/progress/review';

/** Driving port: what the UI shows about this device's saved progress, and the Clear Device Progress button. */
export interface ProgressPort {
  /** Streak, mastered and due counts over the signs the catalog shows now. */
  getSummary(): ProgressSummary;
  isModuleCleared(moduleSlug: string): boolean;
  /** The best letters signed in one Speedrun, per timing mode (0 before any). */
  speedrunBest(relaxed: boolean): number;
  /** False once this browser refused to save (progress then lasts for this session only). */
  isSaved(): boolean;
  /** Deletes this device's saved progress (theme and Classroom Mode stay). */
  clearProgress(): void;
}
