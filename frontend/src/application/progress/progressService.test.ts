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

  it('isSignMastered: true only at full mastery, for one sign (the "mastered" tick on sign cards)', () => {
    const sign = (m: number) => ({ m, seen: '2026-11-20', due: '2026-12-01' });
    const { progress } = setup({ ...emptyProgress(), signs: { 'alphabet-a': sign(5), 'alphabet-b': sign(4) } });
    expect(progress.isSignMastered('alphabet-a')).toBe(true);
    expect(progress.isSignMastered('alphabet-b')).toBe(false);
    expect(progress.isSignMastered('alphabet-c')).toBe(false); // never seen
    expect(progress.getSummary().mastered).toBe(1); // the same rule as the count
  });

  describe('nickname', () => {
    it('is none at first; a valid one is saved in the record, shown with a capital first letter, and can be removed', () => {
      const { box, progress } = setup();
      expect(progress.getNickname()).toBeNull();
      expect(progress.setNickname('anna')).toBe(false);
      expect(progress.setNickname('A')).toBe(false);
      expect(box.writes).toBe(0);
      expect(progress.setNickname('ANNA')).toBe(true);
      expect(progress.getNickname()).toBe('Anna');
      expect(box.stored).toMatchObject({ nickname: 'ANNA' });
      progress.removeNickname();
      expect(progress.getNickname()).toBeNull();
      expect(box.stored).toMatchObject({ nickname: null });
    });

    it('goes with Clear Device Progress, travels in a backup, and is replaced by a restore', () => {
      const { progress } = setup();
      progress.setNickname('ANNA');
      expect(JSON.parse(progress.backup().text).progress.nickname).toBe('ANNA');
      const withoutOne = progress.backup().text.replace('"ANNA"', 'null');
      progress.setNickname('ELLA');
      expect(progress.restore(progress.backup().text.replace('"ELLA"', '"JESSA"'))).toEqual({ ok: true });
      expect(progress.getNickname()).toBe('Jessa');
      progress.restore(withoutOne);
      expect(progress.getNickname()).toBeNull();
      progress.setNickname('ANNA');
      progress.clearProgress();
      expect(progress.getNickname()).toBeNull();
    });
  });

  describe('backup and restore', () => {
    const backed = { ...emptyProgress(), lessons: { 'alphabet-a-m': [1] }, barya: 40, streak: { current: 3, best: 3, last: '2026-11-22' } };
    const fileFor = (progress: ProgressState, savedOn = '2026-11-20') =>
      JSON.stringify({ app: 'handson', kind: 'progress-backup', v: 1, savedOn, progress });

    it('backup() gives a dated file of this device record, which restore() accepts', () => {
      const { progress } = setup(backed);
      const file = progress.backup();
      expect(file.fileName).toBe('monkeysign-progress-2026-11-23.json');
      expect(JSON.parse(file.text)).toEqual({ app: 'handson', kind: 'progress-backup', v: 1, savedOn: '2026-11-23', progress: backed });
    });

    it('previewRestore() compares the backup with this device and changes nothing', () => {
      const { box, progress } = setup();
      progress.lessonDone('alphabet-a-m', 2); // this device: streak 1, 15 Barya (lesson + new day)
      const writes = box.writes;
      expect(progress.previewRestore(fileFor(backed))).toMatchObject({
        ok: true,
        savedOn: '2026-11-20',
        backup: { streak: 3, barya: 40, mastered: 0 },
        device: { streak: 1, barya: 15 },
      });
      expect(progress.previewRestore('not json')).toEqual({ ok: false, error: 'NOT_JSON' });
      expect(box.writes).toBe(writes);
      expect(progress.completedLessons('alphabet-a-m')).toEqual([2]);
    });

    it('restore() replaces this device record with the backup and saves it', () => {
      const { box, progress } = setup();
      progress.lessonDone('alphabet-a-m', 2);
      expect(progress.restore(fileFor(backed))).toEqual({ ok: true });
      expect(progress.state()).toEqual(backed);
      expect(box.stored).toEqual(backed);
      expect(progress.getSummary()).toMatchObject({ streak: 3, barya: 40 });
    });

    it('a bad file restores nothing', () => {
      const { box, progress } = setup(backed);
      const writes = box.writes;
      expect(progress.restore(fileFor({ v: 1 } as unknown as ProgressState))).toEqual({ ok: false, error: 'NOT_A_BACKUP' });
      expect(progress.state()).toEqual(backed);
      expect(box.writes).toBe(writes);
    });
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

  it('records Practice and Master: the stage, the streak, then 5 and 10 Barya the first time and 2 on a replay', () => {
    const { progress } = setup({ ...emptyProgress(), lessons: { 'alphabet-a-m': [1] } });
    expect(progress.lessonStage('alphabet-a-m', 1)).toBe(1);
    progress.stageDone('alphabet-a-m', 1, 2);
    expect(progress.lessonStage('alphabet-a-m', 1)).toBe(2);
    expect(progress.state()).toMatchObject({ barya: 5 + 5, xp: 40, streak: { current: 1, last: '2026-11-23' } }); // new day + Practice
    progress.stageDone('alphabet-a-m', 1, 3);
    expect(progress.lessonStage('alphabet-a-m', 1)).toBe(3);
    expect(progress.state().barya).toBe(20);
    expect(progress.state().xp).toBe(100); // 40 + 60
    progress.stageDone('alphabet-a-m', 1, 2);
    progress.stageDone('alphabet-a-m', 1, 3);
    expect(progress.state().barya).toBe(24); // replays
    expect(progress.state().xp).toBe(140); // +20 + 20 for replays
    expect(progress.lessonStage('alphabet-a-m', 1)).toBe(3);
  });

  it('settles a lost streak once its scene was shown: the count goes, the best stays', () => {
    const { box, progress } = setup({ ...emptyProgress(), streak: { current: 5, best: 7, last: '2026-11-20' } });
    expect(progress.getSummary().lostStreak).toBe(5);
    progress.settleLostStreak();
    expect(progress.getSummary()).toMatchObject({ streak: 0, bestStreak: 7, lostStreak: 0, bored: true }); // Mon stays bored
    expect(box.stored).toMatchObject({ streak: { current: 0, best: 7, last: '2026-11-20' } });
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

