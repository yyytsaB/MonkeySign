import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import { emptyProgress, type ProgressState } from '../../domain/progress/progress';
import type { ProgressStoragePort } from '../../ports/outbound/progressStoragePort';
import { createCatalogService } from '../catalog/catalogService';
import { createProgressService } from './progressService';

const catalog = createCatalogService({ readRawCatalog: () => catalogJson });
const memoryStorage = (initial: unknown = null, canSave = true) => {
  const box = { stored: initial, writes: 0 };
  const storage: ProgressStoragePort = {
    read: () => box.stored,
    write: (s: ProgressState) => {
      box.writes += 1;
      if (canSave) box.stored = JSON.parse(JSON.stringify(s));
      return canSave;
    },
    clear: () => void (box.stored = null),
  };
  return { box, storage };
};
const setup = (initial?: unknown, canSave?: boolean) => {
  const clock = { today: '2026-11-23' };
  const { box, storage } = memoryStorage(initial, canSave);
  return { box, clock, progress: createProgressService(catalog, storage, () => clock.today) };
};

describe('ProgressService', () => {
  it('loads the saved record and saves every change', () => {
    const { box, progress } = setup({ ...emptyProgress(), lessons: { 'alphabet-a-m': [1] } });
    expect(progress.completedLessons('alphabet-a-m')).toEqual([1]);
    progress.lessonDone('alphabet-a-m', 2);
    progress.moduleCleared('alphabet-a-m');
    expect(box.stored).toMatchObject({ lessons: { 'alphabet-a-m': [1, 2] }, cleared: ['alphabet-a-m'], streak: { current: 1, last: '2026-11-23' } });
    expect(progress.isModuleCleared('alphabet-a-m')).toBe(true);
  });

  it('starts fresh from a corrupt record', () => {
    expect(setup('garbage').progress.state()).toEqual(emptyProgress());
  });

  it('does not save when nothing changed', () => {
    const { box, progress } = setup();
    progress.lessonDone('alphabet-a-m', 1);
    progress.activityDone('BOSS_FIGHT'); // a lost fight later the same day: no streak or Barya change
    expect(box.writes).toBe(1);
  });

  it('keeps progress for the session when the browser cannot save, and says so', () => {
    const { progress } = setup(null, false);
    expect(progress.isSaved()).toBe(true);
    progress.lessonDone('alphabet-a-m', 1);
    expect(progress.isSaved()).toBe(false);
    expect(progress.completedLessons('alphabet-a-m')).toEqual([1]);
  });

  it('clears the saved record and starts over', () => {
    const { box, progress } = setup();
    progress.lessonDone('alphabet-a-m', 1);
    progress.clearProgress();
    expect(box.stored).toBeNull();
    expect(progress.state()).toEqual(emptyProgress());
  });

  it('summarises over the catalog signs, with the streak from the injected day', () => {
    const { clock, progress } = setup();
    progress.signAnswered('alphabet-a', 'CAMERA', true);
    progress.speedrunFinished(12, false);
    expect(progress.getSummary()).toMatchObject({ streak: 1, total: 36, seen: 1, due: 0, activeToday: true });
    expect(progress.speedrunBest(false)).toBe(12);
    expect(progress.speedrunBest(true)).toBe(0);
    clock.today = '2026-11-26';
    expect(progress.getSummary()).toMatchObject({ streak: 0, bored: true, due: 1 });
  });

  it('records the Alphabet Finale: streak, letter pay, the 20 bonus only on the first clear, done and best time', () => {
    const { progress } = setup();
    progress.alphabetFinaleFinished({ signed: 20, cueCards: true, cleared: false, timeMs: 120_000, bestTimeCounts: false });
    expect(progress.state().streak.current).toBe(1);
    expect(progress.getSummary().barya).toBe(5 + 10); // new day + 20 letters halved
    expect(progress.alphabetFinale()).toEqual({ done: false, bestMs: 0 });
    progress.alphabetFinaleFinished({ signed: 24, cueCards: true, cleared: true, timeMs: 110_000, bestTimeCounts: false });
    expect(progress.getSummary().barya).toBe(15 + 12 + 20); // first clear
    expect(progress.alphabetFinale()).toEqual({ done: true, bestMs: 0 });
  });

  it('pays the Alphabet Finale bonus once and keeps the daily cap', () => {
    const { progress, clock } = setup();
    progress.alphabetFinaleFinished({ signed: 26, cueCards: false, cleared: true, timeMs: 90_000, bestTimeCounts: true });
    expect(progress.getSummary().barya).toBe(50); // 5 + 26 + 20 = 51, capped at 50
    clock.today = '2026-11-24';
    progress.alphabetFinaleFinished({ signed: 26, cueCards: false, cleared: true, timeMs: 80_000, bestTimeCounts: true });
    expect(progress.getSummary().barya).toBe(50 + 5 + 26); // no second bonus
    expect(progress.alphabetFinale()).toEqual({ done: true, bestMs: 80_000 });
  });

  it('earns Barya: 10 a lesson, 1 per right quiz answer, 5 a review, 1 per Speedrun letter (half relaxed), 30 a win, +5 a new day', () => {
    const { progress, clock } = setup();
    progress.lessonDone('alphabet-a-m', 1); // 10 + 5 (first activity today)
    expect(progress.getSummary().barya).toBe(15);
    progress.activityDone('QUIZ', 6);
    progress.activityDone('REVIEW');
    progress.speedrunFinished(9, true);
    progress.speedrunFinished(3, false);
    expect(progress.getSummary()).toMatchObject({ barya: 33, baryaToday: 33 });
    progress.moduleCleared('alphabet-a-m'); // 30, but only 17 left under today's cap of 50
    expect(progress.getSummary()).toMatchObject({ barya: 50, baryaToday: 50 });
    clock.today = '2026-11-24';
    progress.activityDone('BOSS_FIGHT'); // a lost fight: only the new-day bonus
    expect(progress.getSummary()).toMatchObject({ barya: 55, baryaToday: 5 });
  });

  it('pays less for replays and repeated reviews: a lesson again 2, a cleared boss again 10, a second review 0', () => {
    const { progress } = setup();
    progress.lessonDone('alphabet-a-m', 1); // 10 + 5 new day
    progress.lessonDone('alphabet-a-m', 1); // replay: 2
    progress.moduleCleared('alphabet-a-m'); // 30
    progress.moduleCleared('alphabet-a-m'); // again: 10 (cap: only 3 left)
    expect(progress.getSummary().barya).toBe(50);
    const { progress: other } = setup();
    other.activityDone('REVIEW'); // 5 + 5 new day
    other.activityDone('REVIEW'); // nothing
    other.lessonDone('alphabet-a-m', 1);
    other.lessonDone('alphabet-a-m', 1);
    expect(other.getSummary().barya).toBe(10 + 10 + 2);
  });

  it('lists the store by shelf, opening shelves as modules are cleared, and buys with Barya', () => {
    const { progress } = setup({ ...emptyProgress(), barya: 60, cleared: ['alphabet-a-m', 'everyday-greetings', 'gone-module'] });
    let store = progress.getStore();
    expect(store).toMatchObject({ barya: 60, modulesCleared: 2, moduleCount: 4, shelvesOpen: 2 });
    expect(store.items.map((i) => [i.id, i.open, i.affordable, i.owned])).toEqual([
      ['BROWNOUT_PASS', true, true, 0],
      ['KAPE', true, true, 0],
      ['PANDESAL', true, true, 0],
      ['PAMATO', false, true, 0],
    ]);
    store = progress.buy('PANDESAL');
    expect(store.barya).toBe(20);
    expect(store.items.find((i) => i.id === 'PANDESAL')).toMatchObject({ owned: 1, affordable: false });
    expect(progress.state().items.PANDESAL).toBe(1);
    expect(() => progress.buy('PAMATO')).toThrow('SHELF_LOCKED');
    expect(() => progress.buy('KAPE')).toThrow('NOT_ENOUGH_BARYA');
  });

  it('settles a broken streak before a purchase: Brownout Passes bought after the missed days do not rescue it', () => {
    const { progress } = setup({ ...emptyProgress(), barya: 100, cleared: ['alphabet-a-m'], streak: { current: 6, best: 6, last: '2026-11-20' } });
    expect(progress.getSummary().streak).toBe(0); // away 3 days, no passes
    progress.buy('BROWNOUT_PASS');
    progress.buy('BROWNOUT_PASS');
    expect(progress.getSummary()).toMatchObject({ streak: 0, bestStreak: 6, brownoutPasses: 2 });
    progress.activityDone('REVIEW');
    expect(progress.state().streak).toEqual({ current: 1, best: 6, last: '2026-11-23' });
    expect(progress.state().items.BROWNOUT_PASS).toBe(2); // kept for a later missed day
  });

  it('uses passes owned before a purchase for the days already missed', () => {
    const { progress } = setup({
      ...emptyProgress(),
      barya: 100,
      cleared: ['alphabet-a-m'],
      streak: { current: 6, best: 6, last: '2026-11-21' },
      items: { ...emptyProgress().items, BROWNOUT_PASS: 1 },
    });
    progress.buy('BROWNOUT_PASS'); // the owned pass covers 22 Nov first; the new one is kept
    expect(progress.state().items.BROWNOUT_PASS).toBe(1);
    progress.activityDone('REVIEW');
    expect(progress.state().streak).toMatchObject({ current: 7, last: '2026-11-23' });
  });
});

