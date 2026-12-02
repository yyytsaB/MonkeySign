import type { AchievementOverview } from '../../domain/progress/achievements';
import type { BackupError } from '../../domain/progress/backup';
import type { LocalDate } from '../../domain/progress/progress';
import type { ProgressSummary } from '../../domain/progress/review';

/** What restoring a backup file would bring back, next to this device's progress now; or why the file cannot. */
export type RestorePreview =
  | { ok: true; savedOn: LocalDate; backup: ProgressSummary; device: ProgressSummary }
  | { ok: false; error: BackupError };

/** Driving port: what the UI shows about this device's saved progress, and the Clear Device Progress button. */
export interface ProgressPort {
  /** Streak, mastered and due counts over the signs the catalog shows now. */
  getSummary(): ProgressSummary;
  /** Lifetime XP, Banana Growth stage, and Earned / In-Progress / Not-Started badges. */
  getAchievements(): AchievementOverview;
  /** The streak-lost scene was shown: the ended streak goes to 0 (the best and the last active day stay), so it shows once. */
  settleLostStreak(): void;
  /** This sign reached full mastery on this device (the "mastered" tick on sign cards). */
  isSignMastered(signId: string): boolean;
  isModuleCleared(moduleSlug: string): boolean;
  /** The best letters signed in one Speedrun, per timing mode (0 before any). */
  speedrunBest(relaxed: boolean): number;
  /** False once this browser refused to save (progress then lasts for this session only). */
  isSaved(): boolean;
  /** Deletes this device's saved progress (theme and Classroom Mode stay). */
  clearProgress(): void;
  /** Download my progress: a dated file of this device's record (the nickname, if any, is its only personal field). */
  backup(): { fileName: string; text: string };
  /** Reads a backup file's text without changing anything. */
  previewRestore(text: string): RestorePreview;
  /** Replaces this device's progress with the backup's and saves it; a bad file changes nothing. */
  restore(text: string): { ok: true } | { ok: false; error: BackupError };
  /** The learner's signed nickname for display ("Anna"), or null when none. */
  getNickname(): string | null;
  /** Saves the signed letters ("ANNA"); false, and nothing saved, unless they are 2–12 of A–Z. */
  setNickname(letters: string): boolean;
  removeNickname(): void;
}
