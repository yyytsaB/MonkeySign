import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../catalog/catalogService';
import { createLessonQuizService } from './lessonQuizService';

// SYNTHETIC_TEST_ONLY: a 7-sign module (lessons of 4 and 3) and a 3-sign module (one lesson).
const sign = (id: string) => ({
  id,
  slug: id,
  category: 'COMMON_PHRASES',
  fslGloss: id.toUpperCase(),
  filipinoMeaning: `Filipino ${id}`,
  englishMeaning: `English ${id}`,
  fslUsageNote: 'Synthetic.',
  scoringMode: 'SELF_CHECK_VIDEO',
  creditSource: { title: 'Synthetic', verificationStatus: 'PROTOTYPE_SEED', url: null, reviewedBy: null, reviewedOn: null },
  referenceMedia: [{ type: 'VIDEO', src: '/media/demo.webm', description: 'Synthetic demo', captions: { src: '/media/demo.vtt', language: 'en' } }],
});
const module = (slug: string, n: number) => ({
  slug,
  titleFilipino: slug,
  titleEnglish: slug,
  notes: [],
  signs: Array.from({ length: n }, (_, i) => sign(`${slug}-${i + 1}`)),
});
const lessons = () =>
  createLessonQuizService(
    createCatalogService({ readRawCatalog: () => ({ schemaVersion: 1, modules: [module('phrases', 7), module('greetings', 3)] }) }),
  );

describe('LessonQuizPort — lesson path', () => {
  it('lists a module as short lessons with only Lesson 1 open', () => {
    expect(lessons().listLessons('phrases')).toEqual([
      { number: 1, signCount: 4, available: true, completed: false },
      { number: 2, signCount: 3, available: false, completed: false },
    ]);
    expect(lessons().listLessons('greetings')).toEqual([{ number: 1, signCount: 3, available: true, completed: false }]);
    expect(lessons().listLessons('missing')).toEqual([]);
  });

  it('introduces each sign of a lesson in order, then finishes it and opens the next lesson', () => {
    const port = lessons();
    expect(port.startLesson('phrases', 1)).toMatchObject({
      moduleSlug: 'phrases',
      lessonNumber: 1,
      stepIndex: 0,
      stepCount: 4,
      step: { kind: 'INTRO', signId: 'phrases-1' },
      sign: { id: 'phrases-1' },
      finished: false,
    });
    expect(port.continueLesson()).toMatchObject({ stepIndex: 1, sign: { id: 'phrases-2' } });
    port.continueLesson();
    port.continueLesson();
    expect(port.continueLesson()).toMatchObject({ stepIndex: 4, stepCount: 4, step: null, sign: null, finished: true });
    expect(port.listLessons('phrases').map((l) => [l.available, l.completed])).toEqual([
      [true, true],
      [true, false],
    ]);
    expect(port.continueLesson()).toMatchObject({ finished: true }); // stays finished
  });

  it('refuses a locked or unknown lesson', () => {
    const port = lessons();
    expect(port.startLesson('phrases', 2)).toBeUndefined();
    expect(port.startLesson('phrases', 9)).toBeUndefined();
    expect(port.startLesson('missing', 1)).toBeUndefined();
  });

  it('keeps unlocks for this session only: a new service starts locked again', () => {
    const port = lessons();
    port.startLesson('greetings', 1);
    for (let i = 0; i < 3; i++) port.continueLesson();
    expect(port.listLessons('greetings')[0].completed).toBe(true);
    expect(lessons().listLessons('greetings')[0].completed).toBe(false);
  });

  it('throws when continuing with no lesson started', () => {
    expect(() => lessons().continueLesson()).toThrow('NO_ACTIVE_LESSON');
  });
});
