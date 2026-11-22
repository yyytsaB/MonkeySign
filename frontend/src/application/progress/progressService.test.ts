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
    progress.lessonDone('alphabet-a-m', 1);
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
});
