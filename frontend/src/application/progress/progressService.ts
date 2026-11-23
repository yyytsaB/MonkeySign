import {
  emptyProgress,
  parseProgress,
  recordActivity,
  recordLessonDone,
  recordModuleCleared,
  recordSignAttempt,
  recordSpeedrun,
  type LocalDate,
  type ProgressState,
} from '../../domain/progress/progress';
import { getDailyReviewQueue, getProgressSummary } from '../../domain/progress/review';
import { BARYA, earnBarya, speedrunBarya } from '../../domain/progress/store';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { ProgressPort } from '../../ports/inbound/progressPort';
import type { ProgressRecorderPort } from '../../ports/outbound/progressRecorderPort';
import type { ProgressStoragePort } from '../../ports/outbound/progressStoragePort';

export type ProgressService = ProgressPort & ProgressRecorderPort & {
  /** The current record (read-only; tests inspect it). */
  state(): ProgressState;
};

/**
 * Holds this device's progress record, saving it after every change. `today` is the injected device-local date
 * (the composition root reads the real clock; tests pass fixed dates).
 */
export function createProgressService(catalog: CatalogQueryPort, storage: ProgressStoragePort, today: () => LocalDate): ProgressService {
  let state = parseProgress(storage.read());
  let saved = true;
  const change = (next: ProgressState) => {
    if (next === state) return;
    state = next;
    saved = storage.write(state) && saved;
  };
  const signIds = () => catalog.loadFslCatalog().modules.flatMap((m) => m.signs.map((s) => s.id));

  return {
    state: () => state,
    completedLessons: (slug) => state.lessons[slug] ?? [],
    isModuleCleared: (slug) => state.cleared.includes(slug),
    lessonDone(slug, lessonNumber) {
      change(earnBarya(recordActivity(recordLessonDone(state, slug, lessonNumber), 'LESSON', today()), BARYA.LESSON));
    },
    moduleCleared(slug) {
      change(earnBarya(recordModuleCleared(state, slug), BARYA.BOSS_WIN));
    },
    activityDone(kind, rightAnswers = 0) {
      const earned = kind === 'QUIZ' ? rightAnswers * BARYA.QUIZ_RIGHT_ANSWER : kind === 'REVIEW' ? BARYA.REVIEW : 0;
      change(earnBarya(recordActivity(state, kind, today()), earned));
    },
    signAnswered(signId, evidence, correct) {
      change(recordSignAttempt(state, { signId, evidence, correct }, today()));
    },
    speedrunFinished(letters, relaxed) {
      change(earnBarya(recordActivity(recordSpeedrun(state, letters, relaxed), 'SPEEDRUN', today()), speedrunBarya(letters, relaxed)));
    },
    getSummary: () => getProgressSummary(state, signIds(), today()),
    reviewQueue: () => getDailyReviewQueue(state, signIds(), today()),
    speedrunBest: (relaxed) => state.speedrunBest[relaxed ? 'relaxed' : 'timed'],
    isSaved: () => saved,
    clearProgress() {
      storage.clear();
      state = emptyProgress();
    },
  };
}

/** Progress kept for this session only (nothing saved): the default for services and tests without storage. */
export const createSessionProgress = (catalog: CatalogQueryPort, today: () => LocalDate = () => '2026-01-01') =>
  createProgressService(catalog, { read: () => null, write: () => true, clear: () => {} }, today);
