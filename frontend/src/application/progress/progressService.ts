import {
  addXp,
  emptyProgress,
  MAX_MASTERY,
  parseProgress,
  recordActivity,
  recordAlphabetFinale,
  recordBossOutcome,
  recordLessonDone,
  recordModuleCleared,
  recordPowerupUsed,
  recordSignAttempt,
  recordSpeedrun,
  settleStreak,
  endLostStreak,
  lessonStage,
  recordStageDone,
  type LocalDate,
  type ProgressState,
} from '../../domain/progress/progress';
import { evaluateAchievements, XP_REWARDS } from '../../domain/progress/achievements';
import { backupFileName, readBackup, toBackup } from '../../domain/progress/backup';
import { displayNickname, isNickname } from '../../domain/progress/nickname';
import { getDailyReviewQueue, getProgressSummary } from '../../domain/progress/review';
import { BARYA, buyItem, earnBarya, finaleBarya, recordReviewReward, shelvesOpen, speedrunBarya, STORE_ITEMS, useItem } from '../../domain/progress/store';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { ProgressPort } from '../../ports/inbound/progressPort';
import type { StorePort, StoreState } from '../../ports/inbound/storePort';
import type { ProgressRecorderPort } from '../../ports/outbound/progressRecorderPort';
import type { ProgressStoragePort } from '../../ports/outbound/progressStoragePort';

export type ProgressService = ProgressPort & ProgressRecorderPort & StorePort & {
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
  /** Shelves count only modules the catalog shows now. */
  const store = (): StoreState => {
    const slugs = catalog.loadFslCatalog().modules.map((m) => m.slug);
    const modulesCleared = state.cleared.filter((slug) => slugs.includes(slug)).length;
    const open = shelvesOpen(modulesCleared, slugs.length);
    return {
      barya: state.barya,
      modulesCleared,
      moduleCount: slugs.length,
      shelvesOpen: open,
      items: STORE_ITEMS.map((item) => ({ ...item, open: item.shelf <= open, affordable: state.barya >= item.price, owned: state.items[item.id] })),
    };
  };

  return {
    state: () => state,
    completedLessons: (slug) => state.lessons[slug] ?? [],
    lessonStage: (slug, lessonNumber) => lessonStage(state, slug, lessonNumber),
    stageDone(slug, lessonNumber, stage) {
      const replay = lessonStage(state, slug, lessonNumber) >= stage;
      const day = today();
      const pay = replay ? BARYA.STAGE_REPLAY : stage === 2 ? BARYA.PRACTICE : BARYA.MASTER;
      const xp = replay ? XP_REWARDS.STAGE_REPLAY : stage === 2 ? XP_REWARDS.PRACTICE : XP_REWARDS.MASTER;
      const earned = earnBarya(recordActivity(recordStageDone(state, slug, lessonNumber, stage), 'LESSON', day), pay, day);
      change(addXp(earned, xp));
    },
    isModuleCleared: (slug) => state.cleared.includes(slug),
    lessonDone(slug, lessonNumber) {
      const replay = state.lessons[slug]?.includes(lessonNumber) ?? false;
      const day = today();
      const earned = earnBarya(recordActivity(recordLessonDone(state, slug, lessonNumber), 'LESSON', day), replay ? BARYA.LESSON_REPLAY : BARYA.LESSON, day);
      change(addXp(earned, replay ? XP_REWARDS.LESSON_REPLAY : XP_REWARDS.LESSON));
    },
    moduleCleared(slug) {
      const again = state.cleared.includes(slug);
      const earned = earnBarya(recordModuleCleared(state, slug), again ? BARYA.BOSS_REWIN : BARYA.BOSS_WIN, today());
      change(addXp(earned, again ? XP_REWARDS.BOSS_REWIN : XP_REWARDS.BOSS_WIN));
    },
    bossFightFinished(outcome) {
      change(recordBossOutcome(state, outcome));
    },
    activityDone(kind, rightAnswers = 0) {
      const day = today();
      const done = recordActivity(state, kind, day);
      if (kind === 'REVIEW') change(addXp(recordReviewReward(done, day), XP_REWARDS.DAILY_REVIEW));
      else {
        const baryaNext = earnBarya(done, kind === 'QUIZ' ? rightAnswers * BARYA.QUIZ_RIGHT_ANSWER : 0, day);
        const xpGain = kind === 'QUIZ' ? rightAnswers * XP_REWARDS.QUIZ_RIGHT_ANSWER : 0;
        change(addXp(baryaNext, xpGain));
      }
    },
    signAnswered(signId, evidence, correct) {
      change(recordSignAttempt(state, { signId, evidence, correct }, today()));
    },
    speedrunFinished(letters, relaxed) {
      const day = today();
      const earned = earnBarya(recordActivity(recordSpeedrun(state, letters, relaxed), 'SPEEDRUN', day), speedrunBarya(letters, relaxed), day);
      change(addXp(earned, XP_REWARDS.SPEEDRUN_BASE + letters * XP_REWARDS.SPEEDRUN_PER_LETTER));
    },
    alphabetFinaleFinished(run) {
      const day = today();
      const firstClear = run.cleared && !state.alphabetRun.done;
      const done = recordActivity(recordAlphabetFinale(state, run), 'ALPHABET_FINALE', day);
      const earned = earnBarya(done, finaleBarya(run.signed, run.cueCards, firstClear), day);
      change(addXp(earned, run.cleared ? (firstClear ? XP_REWARDS.FINALE_FIRST_CLEAR : XP_REWARDS.FINALE_REPLAY) : Math.max(10, run.signed)));
    },
    alphabetFinale: () => state.alphabetRun,
    getSummary: () => getProgressSummary(state, signIds(), today()),
    getAchievements: () => evaluateAchievements(state, catalog.loadFslCatalog().modules.map((m) => m.slug)),
    isSignMastered: (signId) => state.signs[signId]?.m === MAX_MASTERY,
    reviewQueue: () => getDailyReviewQueue(state, signIds(), today()),
    speedrunBest: (relaxed) => state.speedrunBest[relaxed ? 'relaxed' : 'timed'],
    isSaved: () => saved,
    getStore: store,
    itemsOwned: () => state.items,
    useItem(id) {
      if (state.items[id] < 1) return false;
      change(recordPowerupUsed(useItem(state, id)));
      return true;
    },
    buy(id) {
      change(buyItem(settleStreak(state, today()), id, store().shelvesOpen));
      return store();
    },
    settleLostStreak() {
      change(endLostStreak(state, today()));
    },
    clearProgress() {
      storage.clear();
      state = emptyProgress();
    },
    backup() {
      const day = today();
      return { fileName: backupFileName(day), text: JSON.stringify(toBackup(state, day)) };
    },
    previewRestore(text) {
      const read = readBackup(text);
      if (!read.ok) return read;
      const ids = signIds();
      return {
        ok: true,
        savedOn: read.savedOn,
        backup: getProgressSummary(read.progress, ids, today()),
        device: getProgressSummary(state, ids, today()),
      };
    },
    restore(text) {
      const read = readBackup(text);
      if (!read.ok) return read;
      change(read.progress);
      return { ok: true };
    },
    getNickname: () => (state.nickname ? displayNickname(state.nickname) : null),
    setNickname(letters) {
      if (!isNickname(letters)) return false;
      change({ ...state, nickname: letters });
      return true;
    },
    removeNickname() {
      if (state.nickname !== null) change({ ...state, nickname: null });
    },
  };
}

/** Progress kept for this session only (nothing saved): the default for services and tests without storage. */
export const createSessionProgress = (catalog: CatalogQueryPort, today: () => LocalDate = () => '2026-01-01') =>
  createProgressService(catalog, { read: () => null, write: () => true, clear: () => {} }, today);
