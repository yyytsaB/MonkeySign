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
// SYNTHETIC_TEST_ONLY: four letters, each with its own picture, so lessons include exercises.
const letter = (l: string) => ({
  ...sign(`letter-${l}`),
  category: 'ALPHABET',
  englishMeaning: `Letter ${l.toUpperCase()}`,
  referenceMedia: [
    { type: 'VIDEO', src: `/media/letter-${l}.webm`, description: 'Synthetic demo', captions: { src: '/media/demo.vtt', language: 'en' } },
    { type: 'ILLUSTRATION', src: `/media/letter-${l}.jpg`, description: `Synthetic letter ${l}` },
  ],
});
const letters = { slug: 'letters', titleFilipino: 'Titik', titleEnglish: 'Letters', notes: [], signs: ['a', 'b', 'c', 'd'].map(letter) };
const lessons = (random: () => number = () => 0.5) =>
  createLessonQuizService(
    createCatalogService({
      readRawCatalog: () => ({ schemaVersion: 1, modules: [module('phrases', 7), module('greetings', 3), letters] }),
    }),
    random,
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

describe('LessonQuizPort — exercises', () => {
  const toFirstExercise = (port: ReturnType<typeof lessons>) => {
    let run = port.startLesson('letters', 1)!;
    while (run.step?.kind === 'INTRO') run = port.continueLesson();
    return run;
  };

  it('introduces four letters, then asks each one by meaning and by picture, scored out of eight', () => {
    const port = lessons();
    const run = toFirstExercise(port);
    expect(run).toMatchObject({ stepIndex: 4, stepCount: 12, step: { kind: 'PICK_MEANING' }, answer: null, score: { correct: 0, total: 8 } });
    expect(run.options.map((o) => o.id).sort()).toEqual(['letter-a', 'letter-b', 'letter-c', 'letter-d']);
    expect(run.sign?.id).toBe(run.step?.signId);
  });

  it('marks an answer right or wrong once, then needs Continue', () => {
    const port = lessons();
    const run = toFirstExercise(port);
    const right = run.step!.signId;
    const wrong = run.options.find((o) => o.id !== right)!.id;
    expect(() => port.continueLesson()).toThrow('ANSWER_REQUIRED');
    expect(port.answerStep(wrong)).toMatchObject({ answer: { choiceId: wrong, correct: false }, score: { correct: 0 } });
    expect(port.answerStep(right)).toMatchObject({ answer: { choiceId: wrong, correct: false } }); // first answer stands
    const next = port.continueLesson();
    expect(next).toMatchObject({ stepIndex: 5, answer: null });
    expect(port.answerStep(next.step!.signId)).toMatchObject({ answer: { correct: true }, score: { correct: 1, total: 8 } });
  });

  it('finishes with the score after every exercise is answered', () => {
    const port = lessons();
    let run = toFirstExercise(port);
    while (!run.finished) {
      port.answerStep(run.step!.signId);
      run = port.continueLesson();
    }
    expect(run).toMatchObject({ finished: true, score: { correct: 8, total: 8 }, options: [] });
  });

  it('refuses an answer on an introduction', () => {
    const port = lessons();
    port.startLesson('letters', 1);
    expect(() => port.answerStep('letter-a')).toThrow('NOT_AN_EXERCISE');
  });

  it('orders exercises with the injected random source', () => {
    const order = (r: () => number) => {
      const port = lessons(r);
      const ids: string[] = [];
      let run = toFirstExercise(port);
      while (!run.finished) {
        ids.push(`${run.step!.kind}:${run.step!.signId}:${run.options.map((o) => o.id).join(',')}`);
        port.answerStep(run.step!.signId);
        run = port.continueLesson();
      }
      return ids;
    };
    expect(order(() => 0.1)).toEqual(order(() => 0.1));
    expect(order(() => 0.1)).not.toEqual(order(() => 0.9));
  });
});
