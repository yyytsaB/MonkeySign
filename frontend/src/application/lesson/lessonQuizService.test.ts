import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import type { ProgressRecorderPort } from '../../ports/outbound/progressRecorderPort';
import { createCatalogService } from '../catalog/catalogService';
import { createSessionProgress } from '../progress/progressService';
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
// SYNTHETIC_TEST_ONLY: four camera-scorable letters, each with its own picture, so lessons include every exercise.
// They borrow the shipped Letter A target pose only to be valid catalog entries; no camera runs here.
const letter = (l: string) => ({
  ...sign(`letter-${l}`),
  category: 'ALPHABET',
  fslGloss: l.toUpperCase(),
  englishMeaning: `Letter ${l.toUpperCase()}`,
  scoringMode: 'STATIC_POSE',
  targetPose: (catalogJson.modules[0].signs[0] as { targetPose?: unknown }).targetPose,
  referenceMedia: [{ type: 'ILLUSTRATION', src: `/media/letter-${l}.jpg`, description: `Synthetic letter ${l}` }],
});
const letters = { slug: 'letters', titleFilipino: 'Titik', titleEnglish: 'Letters', notes: [], signs: ['a', 'b', 'c', 'd'].map(letter) };
// SYNTHETIC_TEST_ONLY: a bonus round for the letters module (no scenarios unless a test adds them).
const BONUS = { situations: [], spellWords: [{ moduleSlug: 'letters', draft: true, words: ['BAD', 'CAB'] }] };
const lessons = (random: () => number = () => 0.5, content: unknown = BONUS, progress?: ProgressRecorderPort, now: () => number = () => 0) => {
  const catalog = createCatalogService({
    readRawCatalog: () => ({ schemaVersion: 1, modules: [module('phrases', 7), module('greetings', 3), letters] }),
  });
  return createLessonQuizService(catalog, random, { readRawLessonContent: () => content }, progress ?? createSessionProgress(catalog), now);
};
/** A recorder that starts from the given completed lessons and logs every report. */
const spyRecorder = (done: Record<string, number[]> = {}, stages: Record<string, Record<number, 2 | 3>> = {}) => {
  const log: string[] = [];
  const recorder: ProgressRecorderPort = {
    completedLessons: (slug) => done[slug] ?? [],
    lessonStage: (slug, n) => stages[slug]?.[n] ?? ((done[slug] ?? []).includes(n) ? 1 : 0),
    stageDone: (slug, n, stage) => void log.push(`stage ${slug} ${n} ${stage}`),
    isModuleCleared: () => false,
    lessonDone: (slug, n) => {
      (done[slug] ??= []).push(n);
      log.push(`lesson ${slug} ${n}`);
    },
    moduleCleared: (slug) => void log.push(`cleared ${slug}`),
    activityDone: (kind, right) => void log.push(`activity ${kind}${right === undefined ? '' : ` ${right}`}`),
    signAnswered: (id, evidence, correct) => void log.push(`sign ${id} ${evidence} ${correct}`),
    speedrunFinished: (n, relaxed) => void log.push(`speedrun ${n} ${relaxed}`),
    speedrunBest: () => 0,
    alphabetFinaleFinished: () => void log.push('finale'),
    alphabetFinale: () => ({ done: false, bestMs: 0 }),
    reviewQueue: () => [],
    itemsOwned: () => ({ BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 }),
    useItem: () => false,
  };
  return { recorder, log };
};

describe('LessonQuizPort — lesson path', () => {
  it('lists a module as short lessons with only Lesson 1 open', () => {
    expect(lessons().listLessons('phrases')).toEqual([
      { number: 1, signCount: 4, signIds: ['phrases-1', 'phrases-2', 'phrases-3', 'phrases-4'], available: true, completed: false, bonus: false, stage: 0 },
      { number: 2, signCount: 3, signIds: ['phrases-5', 'phrases-6', 'phrases-7'], available: false, completed: false, bonus: false, stage: 0 },
    ]);
    expect(lessons().listLessons('greetings')).toEqual([
      { number: 1, signCount: 3, signIds: ['greetings-1', 'greetings-2', 'greetings-3'], available: true, completed: false, bonus: false, stage: 0 },
    ]);
    expect(lessons().listLessons('missing')).toEqual([]);
  });

  it("gives each lesson its stage (0 new, 1 learned, 2 practised, 3 mastered); a bonus round has Learn only", () => {
    const { recorder } = spyRecorder({ phrases: [1, 2], letters: [1] }, { phrases: { 1: 3, 2: 2 }, letters: { 2: 3 } });
    expect(lessons(undefined, undefined, recorder).listLessons('phrases').map((l) => l.stage)).toEqual([3, 2]);
    const letters = lessons(undefined, undefined, recorder).listLessons('letters');
    expect(letters.map((l) => [l.bonus, l.stage])).toEqual([
      [false, 1],
      [true, 0], // the bonus round (number 2): Learn only, never a stored stage
    ]);
  });

  it('alphabetLessonsDone(): every lesson of every alphabet module, bonus rounds not needed', () => {
    const { recorder } = spyRecorder();
    const port = lessons(undefined, undefined, recorder);
    const numbers = port.listLessons('letters').filter((l) => !l.bonus).map((l) => l.number);
    expect(port.listLessons('letters').some((l) => l.bonus)).toBe(true);
    expect(port.listLessons('letters').find((l) => l.bonus)?.signIds).toEqual([]); // the bonus spells words, not taught signs
    expect(port.alphabetLessonsDone()).toBe(false);
    for (const n of numbers.slice(0, -1)) recorder.lessonDone('letters', n);
    recorder.lessonDone('phrases', 1); // other modules do not count
    expect(port.alphabetLessonsDone()).toBe(false);
    recorder.lessonDone('letters', numbers[numbers.length - 1]);
    expect(port.alphabetLessonsDone()).toBe(true);
  });

  it('alphabetLessonsDone() is false without an alphabet module (a reviewed-only build)', () => {
    const catalog = createCatalogService({ readRawCatalog: () => ({ schemaVersion: 1, modules: [module('phrases', 7)] }) });
    const port = createLessonQuizService(catalog, () => 0.5, { readRawLessonContent: () => BONUS }, spyRecorder({ phrases: [1, 2] }).recorder, () => 0);
    expect(port.alphabetLessonsDone()).toBe(false);
  });

  // The synthetic signs share one placeholder video, so their only exercise is matching their words.
  const matchAll = (port: ReturnType<typeof lessons>) => {
    const step = port.continueLesson().step;
    if (step?.kind === 'MATCH_PAIRS') for (const id of step.leftIds) port.matchPair(id, id);
  };

  it('introduces each sign of a lesson in order, then finishes it and opens the next lesson', () => {
    const port = lessons();
    expect(port.startLesson('phrases', 1)).toMatchObject({
      moduleSlug: 'phrases',
      lessonNumber: 1,
      stepIndex: 0,
      stepCount: 5,
      step: { kind: 'INTRO', signId: 'phrases-1' },
      sign: { id: 'phrases-1' },
      finished: false,
    });
    expect(port.continueLesson()).toMatchObject({ stepIndex: 1, sign: { id: 'phrases-2' } });
    port.continueLesson();
    port.continueLesson();
    matchAll(port);
    expect(port.continueLesson()).toMatchObject({ stepIndex: 5, stepCount: 5, step: null, sign: null, finished: true });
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

  it('without saved progress, a new service starts locked again', () => {
    const port = lessons();
    port.startLesson('greetings', 1);
    port.continueLesson();
    port.continueLesson();
    matchAll(port);
    port.continueLesson();
    expect(port.listLessons('greetings')[0].completed).toBe(true);
    expect(lessons().listLessons('greetings')[0].completed).toBe(false);
  });

  it('reads saved unlocks from the progress recorder and reports a finished lesson once', () => {
    const { recorder, log } = spyRecorder({ phrases: [1] });
    const port = lessons(undefined, undefined, recorder);
    expect(port.listLessons('phrases').map((l) => [l.available, l.completed])).toEqual([
      [true, true],
      [true, false],
    ]);
    port.startLesson('greetings', 1);
    port.continueLesson();
    port.continueLesson();
    matchAll(port);
    port.continueLesson();
    port.continueLesson();
    expect(log.filter((l) => l.startsWith('lesson'))).toEqual(['lesson greetings 1']);
    expect(port.listLessons('greetings')[0].completed).toBe(true);
  });

  it('throws when continuing with no lesson started', () => {
    expect(() => lessons().continueLesson()).toThrow('NO_ACTIVE_LESSON');
  });
});

describe('LessonQuizPort — stages (spec 010)', () => {
  type Port = ReturnType<typeof lessons>;
  /** Plays the started lesson to its summary, every answer right ("sign it" by a camera match); returns the steps seen. */
  const playAll = (port: Port, run = port.startLesson('letters', 1)!) => {
    const kinds: string[] = [];
    while (!run.finished) {
      const step = run.step!;
      kinds.push(step.kind);
      if (step.kind === 'MATCH_PAIRS') for (const id of step.leftIds) port.matchPair(id, id);
      else if (step.kind === 'SIGN_IT') port.recordCameraMatch();
      else if (step.kind !== 'INTRO' && 'signId' in step) port.answerStep(step.signId);
      run = port.continueLesson();
    }
    return { kinds, run };
  };

  it('a new lesson, and a bonus round, start at Learn (stage 1)', () => {
    expect(lessons().startLesson('letters', 1)).toMatchObject({ stage: 1, step: { kind: 'INTRO' } });
    const { recorder } = spyRecorder({ letters: [1] });
    expect(lessons(undefined, undefined, recorder).startLesson('letters', 2)).toMatchObject({ bonus: true, stage: 1 });
  });

  it('a learned lesson starts at Practice: each sign recalled, every one signed, a match to close; its finish is reported as the stage', () => {
    const { recorder, log } = spyRecorder({ letters: [1] });
    const port = lessons(undefined, undefined, recorder);
    expect(port.startLesson('letters', 1)).toMatchObject({ lessonNumber: 1, stage: 2, stepCount: 9 });
    const { kinds, run } = playAll(port);
    expect(kinds).toEqual([...Array(4).fill('PICK_SIGN'), ...Array(4).fill('SIGN_IT'), 'MATCH_PAIRS']);
    expect(run).toMatchObject({ stage: 2, score: { correct: 9, total: 9, cameraMatches: 4 } });
    expect(log.filter((l) => l.startsWith('lesson') || l.startsWith('stage'))).toEqual(['stage letters 1 2']);
    expect(log).toContain('sign letter-a CAMERA true'); // answers count as mastery evidence, as in Learn
  });
});

describe('LessonQuizPort — Master (spec 010)', () => {
  type Port = ReturnType<typeof lessons>;
  type Run = NonNullable<ReturnType<Port['startLesson']>>;
  /** A practised letters lesson (Master is next), with a clock the test moves. */
  const practised = () => {
    const clock = { t: 0 };
    const { recorder, log } = spyRecorder({ letters: [1] }, { letters: { 1: 2 } });
    return { port: lessons(undefined, undefined, recorder, () => clock.t), clock, log };
  };
  const right = (port: Port, run: Run) => {
    const step = run.step!;
    if (step.kind === 'SIGN_IT') port.recordCameraMatch();
    else if ('signId' in step) port.answerStep(step.signId);
    return port.continueLesson();
  };
  const wrong = (port: Port, run: Run) => {
    const step = run.step!;
    if (step.kind === 'SIGN_IT') port.useCardPick();
    if ('optionIds' in step) port.answerStep(step.optionIds.find((id) => id !== step.signId)!);
    return port.continueLesson();
  };

  it('Learn and Practice have no hearts and no timer', () => {
    expect(lessons().startLesson('letters', 1)).toMatchObject({ hearts: null, remainingMs: null, outOfHearts: false });
    const { recorder } = spyRecorder({ letters: [1] });
    expect(lessons(undefined, undefined, recorder).startLesson('letters', 1)).toMatchObject({ stage: 2, hearts: null, remainingMs: null });
  });

  it('a practised lesson starts Master: every sign picked then signed, 3 hearts; finishing with hearts left reports stage 3', () => {
    const { port, log } = practised();
    let run = port.startLesson('letters', 1)!;
    expect(run).toMatchObject({ stage: 3, stepCount: 8, hearts: { left: 3, max: 3 }, canGoBack: false });
    while (!run.finished) run = right(port, run);
    expect(run).toMatchObject({ outOfHearts: false, hearts: { left: 3 }, score: { correct: 8, total: 8, cameraMatches: 4 } });
    expect(log.filter((l) => /^(lesson|stage|activity)/.test(l))).toEqual(['stage letters 1 3']);
  });

  it('a mistake costs a heart and is not asked again; out of hearts ends the run (the activity counts, not the stage)', () => {
    const { port, log } = practised();
    let run = port.startLesson('letters', 1)!;
    run = wrong(port, run);
    expect(run).toMatchObject({ stepCount: 8, hearts: { left: 2 }, isRetry: false });
    run = right(port, run);
    run = wrong(port, run);
    expect(run.hearts?.left).toBe(1);
    port.answerStep((run.step as { optionIds: readonly string[] }).optionIds.find((id) => id !== (run.step as { signId: string }).signId)!);
    expect(port.continueLesson()).toMatchObject({ finished: true, outOfHearts: true, hearts: { left: 0 }, step: null });
    expect(log.filter((l) => /^(lesson|stage|activity)/.test(l))).toEqual(['activity LESSON']);
  });

  it('gives 10 s to pick and 15 s to sign by camera; the clock waits while paused; running out costs a heart', () => {
    const { port, clock, log } = practised();
    let run = port.startLesson('letters', 1)!;
    expect(run).toMatchObject({ step: { kind: 'PICK_SIGN' }, remainingMs: 10_000, timerPaused: false });
    clock.t = 4_000;
    expect(port.tickLesson().remainingMs).toBe(6_000);
    port.setLessonTimerPaused(true);
    clock.t = 60_000;
    expect(port.tickLesson()).toMatchObject({ remainingMs: 6_000, timerPaused: true });
    port.setLessonTimerPaused(false);
    clock.t = 66_000;
    run = port.tickLesson();
    expect(run).toMatchObject({ answer: { correct: false }, timedOut: true, hearts: { left: 2 }, remainingMs: null });
    const asked = (run.step as { signId: string }).signId;
    expect(port.answerStep(asked).answer).toMatchObject({ correct: false }); // too late: the time-out stands
    expect(log.filter((l) => l.startsWith('sign '))).toEqual([]); // a time-out is not evidence (the learner may not have looked)
    run = port.continueLesson();
    expect(run).toMatchObject({ remainingMs: 10_000, timedOut: false }); // a fresh clock for every step
    while (run.step?.kind !== 'SIGN_IT') run = right(port, run);
    expect(run.remainingMs).toBe(15_000);
    expect(port.useCardPick().remainingMs).toBe(10_000); // a card pick is a pick
  });

  it('Relaxed timing has no clock; the hearts stay', () => {
    const { port, clock } = practised();
    expect(port.startLesson('letters', 1, { relaxed: true })).toMatchObject({ remainingMs: null, hearts: { left: 3 } });
    clock.t = 600_000;
    expect(port.tickLesson()).toMatchObject({ answer: null, hearts: { left: 3 } });
  });

  it('gives no hints: Show me is refused', () => {
    const { port } = practised();
    let run = port.startLesson('letters', 1)!;
    while (run.step?.kind !== 'SIGN_IT') run = right(port, run);
    expect(() => port.showReference()).toThrow('NO_HINTS');
  });
});

describe('LessonQuizPort — exercises', () => {
  type Port = ReturnType<typeof lessons>;
  type Run = NonNullable<ReturnType<Port['startLesson']>>;
  const toKind = (port: Port, kind: string) => {
    let run = port.startLesson('letters', 1)!;
    while (run.step && run.step.kind !== kind) run = solve(port, run);
    return run;
  };
  /** Answers the current step correctly (a camera match for "sign it"; nothing for an introduction), then continues. */
  const solve = (port: Port, run: Run): Run => {
    const step = run.step!;
    if (step.kind === 'MATCH_PAIRS') for (const id of step.leftIds) port.matchPair(id, id);
    else if (step.kind === 'SIGN_IT') port.recordCameraMatch();
    else if (step.kind === 'SPELL_WORD') for (const id of step.letterIds) port.spellLetter(id);
    else if (step.kind !== 'INTRO' && 'signId' in step) port.answerStep(step.signId);
    return port.continueLesson();
  };
  const askedId = (run: Run) => (run.step && 'signId' in run.step ? run.step.signId : '');

  it('introduces four letters, mixes nine exercises, then ends with two "sign it" steps', () => {
    const port = lessons();
    const run = toKind(port, 'PICK_MEANING');
    expect(run).toMatchObject({ stepIndex: 4, stepCount: 15, answer: null, score: { correct: 0, total: 11 }, signIt: null });
    expect(run.options.map((o) => o.id).sort()).toEqual(['letter-a', 'letter-b', 'letter-c', 'letter-d']);
    expect(run.sign?.id).toBe(askedId(run));
  });

  it('marks an answer right or wrong once, then needs Continue', () => {
    const port = lessons();
    const run = toKind(port, 'PICK_MEANING');
    const right = askedId(run);
    const wrong = run.options.find((o) => o.id !== right)!.id;
    expect(() => port.continueLesson()).toThrow('ANSWER_REQUIRED');
    expect(port.answerStep(wrong)).toMatchObject({ answer: { choiceId: wrong, correct: false }, score: { correct: 0 } });
    expect(port.answerStep(right)).toMatchObject({ answer: { choiceId: wrong, correct: false } }); // first answer stands
    const next = port.continueLesson();
    expect(next).toMatchObject({ stepIndex: 5, answer: null });
    expect(port.answerStep(askedId(next))).toMatchObject({ answer: { correct: true }, score: { correct: 1, total: 11 } });
  });

  it('matches pairs one at a time; a wrong pair is retryable but costs the step its point', () => {
    const port = lessons();
    const run = toKind(port, 'MATCH_PAIRS');
    const step = run.step as Extract<Run['step'], { kind: 'MATCH_PAIRS' }>;
    expect(run.sign).toBeNull();
    expect(run.options.map((o) => o.id)).toEqual(step.leftIds);
    expect(run.match).toEqual({ matchedIds: [], mistakes: 0, lastTry: null });
    const [a, b, ...rest] = step.leftIds;
    expect(port.matchPair(a, b).match).toEqual({ matchedIds: [], mistakes: 1, lastTry: { leftId: a, rightId: b, correct: false } });
    expect(port.matchPair(a, a).match).toMatchObject({ matchedIds: [a], lastTry: { correct: true } });
    expect(port.matchPair(a, a).match?.matchedIds).toEqual([a]); // already matched: nothing changes
    expect(() => port.continueLesson()).toThrow('ANSWER_REQUIRED');
    for (const id of [b, ...rest]) port.matchPair(id, id);
    expect(port.matchPair(b, b)).toMatchObject({ answer: { correct: false } }); // done, with one mistake
    expect(port.continueLesson().match).toBeNull();
  });

  it('finishes with the score after every exercise is answered', () => {
    const port = lessons();
    let run = port.startLesson('letters', 1)!;
    while (!run.finished) run = solve(port, run);
    expect(run).toMatchObject({
      finished: true,
      score: { correct: 11, total: 11, cardPicks: 0, shownReferences: 0 },
      options: [],
      match: null,
    });
  });

  it('scores "sign it" by a camera match; Show me reveals the reference and is counted', () => {
    const port = lessons();
    const run = toKind(port, 'SIGN_IT');
    expect(run).toMatchObject({ stepIndex: 13, signIt: { cardPick: false, shownReference: false }, answer: null });
    expect(run.options.map((o) => o.id)).toContain(askedId(run)); // the card pick waits in reserve
    expect(() => port.answerStep(askedId(run))).toThrow('NOT_A_CHOICE'); // no card pick without asking for it
    expect(() => port.continueLesson()).toThrow('ANSWER_REQUIRED');
    expect(port.showReference().signIt).toEqual({ cardPick: false, shownReference: true });
    expect(port.recordCameraMatch()).toMatchObject({ answer: { choiceId: askedId(run), correct: true } });
    const last = port.continueLesson();
    port.recordCameraMatch();
    expect(port.continueLesson()).toMatchObject({ finished: true, score: { correct: 11, total: 11, shownReferences: 1, cardPicks: 0, cameraMatches: 2 } });
    expect(last.signIt).toEqual({ cardPick: false, shownReference: false }); // Show me is per step
  });

  it('swaps "sign it" to a scored picture card pick when there is no camera', () => {
    const port = lessons();
    const run = toKind(port, 'SIGN_IT');
    const wrong = run.options.find((o) => o.id !== askedId(run))!.id;
    expect(port.useCardPick().signIt).toEqual({ cardPick: true, shownReference: false });
    expect(() => port.recordCameraMatch()).toThrow('CARD_PICK_CHOSEN');
    expect(port.answerStep(wrong)).toMatchObject({ answer: { choiceId: wrong, correct: false } });
    const second = port.continueLesson();
    port.useCardPick();
    port.answerStep(askedId(second));
    const retry = port.continueLesson(); // the missed card pick, asked again
    expect(retry).toMatchObject({ isRetry: true, step: { kind: 'SIGN_IT', signId: askedId(run) }, signIt: { cardPick: false } });
    port.useCardPick();
    port.answerStep(askedId(retry));
    expect(port.continueLesson()).toMatchObject({ finished: true, score: { correct: 10, total: 11, cardPicks: 3, retried: 1, cameraMatches: 0 } });
  });

  it('refuses "sign it" actions on other steps', () => {
    const port = lessons();
    port.startLesson('letters', 1);
    expect(() => port.recordCameraMatch()).toThrow('NOT_A_SIGN_IT');
    expect(() => port.showReference()).toThrow('NOT_A_SIGN_IT');
    expect(() => port.useCardPick()).toThrow('NOT_A_SIGN_IT');
  });

  it('refuses a choice answer outside a choice step, and a pair outside a match step', () => {
    const port = lessons();
    port.startLesson('letters', 1);
    expect(() => port.answerStep('letter-a')).toThrow('NOT_A_CHOICE');
    expect(() => port.matchPair('letter-a', 'letter-a')).toThrow('NOT_A_MATCH');
    expect(() => port.answerStep('letter-a')).toThrow('NOT_A_CHOICE');
    const match = toKind(port, 'MATCH_PAIRS');
    expect(match.step?.kind).toBe('MATCH_PAIRS');
    expect(() => port.answerStep('letter-a')).toThrow('NOT_A_CHOICE');
  });

  it('orders exercises with the injected random source', () => {
    const order = (r: () => number) => {
      const port = lessons(r);
      const ids: string[] = [];
      let run = port.startLesson('letters', 1)!;
      while (!run.finished) {
        ids.push(`${run.step!.kind}:${askedId(run)}:${run.options.map((o) => o.id).join(',')}`);
        run = solve(port, run);
      }
      return ids;
    };
    expect(order(() => 0.1)).toEqual(order(() => 0.1));
    expect(order(() => 0.1)).not.toEqual(order(() => 0.9));
  });

  const wrongOf = (run: Run) => run.options.find((o) => o.id !== askedId(run))!.id;

  it('asks a mistake again at the end, again and again, and only then finishes the lesson', () => {
    const port = lessons();
    let run = toKind(port, 'PICK_MEANING');
    const missed = askedId(run);
    expect(port.answerStep(wrongOf(run))).toMatchObject({ stepCount: 16, isRetry: false }); // one retry added
    run = port.continueLesson();
    while (run.stepIndex < 15) run = solve(port, run);
    expect(run).toMatchObject({ stepIndex: 15, isRetry: true, step: { kind: 'PICK_MEANING', signId: missed }, answer: null });
    expect(port.answerStep(wrongOf(run)).stepCount).toBe(17); // still wrong: asked once more
    run = port.continueLesson();
    expect(run).toMatchObject({ stepIndex: 16, isRetry: true, finished: false });
    expect(port.listLessons('letters')[0].completed).toBe(false);
    port.answerStep(missed);
    expect(port.continueLesson()).toMatchObject({
      finished: true,
      score: { correct: 10, total: 11, retried: 1 }, // the score counts first answers only
    });
    expect(port.listLessons('letters')[0].completed).toBe(true);
  });

  it('treats a match with a wrong pair as a mistake to retry', () => {
    const port = lessons();
    const run = toKind(port, 'MATCH_PAIRS');
    const step = run.step as Extract<Run['step'], { kind: 'MATCH_PAIRS' }>;
    port.matchPair(step.leftIds[0], step.leftIds[1]);
    for (const id of step.leftIds) port.matchPair(id, id);
    expect(port.continueLesson().stepCount).toBe(16);
  });

  it('goes back one step and shows it as it was answered; going forward again adds nothing', () => {
    const port = lessons();
    const run = toKind(port, 'PICK_MEANING');
    port.answerStep(wrongOf(run));
    port.continueLesson();
    expect(port.backLesson()).toMatchObject({ stepIndex: 4, answer: { correct: false }, stepCount: 16 });
    expect(port.answerStep(askedId(run)).answer?.correct).toBe(false); // answered steps stay locked
    expect(port.backLesson()).toMatchObject({ stepIndex: 3, step: { kind: 'INTRO' } });
    port.continueLesson();
    expect(port.continueLesson()).toMatchObject({ stepIndex: 5, stepCount: 16 });
  });

  it('cannot go back before the first step or from the summary', () => {
    const port = lessons();
    expect(port.startLesson('letters', 1)).toMatchObject({ canGoBack: false });
    expect(port.backLesson()).toMatchObject({ stepIndex: 0 });
    let run = port.continueLesson();
    expect(run.canGoBack).toBe(true);
    while (!run.finished) run = solve(port, run);
    expect(run.canGoBack).toBe(false);
    expect(port.backLesson()).toMatchObject({ finished: true });
  });
});

describe('LessonQuizPort — scenarios', () => {
  // SYNTHETIC_TEST_ONLY: scenarios for the three greetings and one phrase from another module.
  const scene = (signId: string) => ({ signId, draft: true, pinoy: `Pinoy ${signId}`, classroom: `Classroom ${signId}` });
  const content = { situations: ['greetings-1', 'greetings-2', 'greetings-3', 'phrases-1'].map(scene), spellWords: [] };

  it('asks a scenario with both tones, offering signs from other modules, scored like a choice', () => {
    const port = lessons(() => 0.5, content);
    let run = port.startLesson('greetings', 1)!;
    while (run.step && run.step.kind !== 'SITUATION') {
      if (run.step?.kind === 'MATCH_PAIRS') for (const id of run.step.leftIds) port.matchPair(id, id);
      run = port.continueLesson();
    }
    expect(run.step?.kind).toBe('SITUATION');
    const asked = run.sign!.id;
    expect(run.situation).toEqual(scene(asked));
    expect(run.sign?.id).toBe(asked);
    expect(run.options.map((o) => o.id).sort()).toEqual(['greetings-1', 'greetings-2', 'greetings-3', 'phrases-1']);
    expect(port.answerStep(asked)).toMatchObject({ answer: { correct: true } });
    expect(port.startLesson('letters', 1)?.situation).toBeNull();
  });

  it('lets a scenario whose answer the camera can score be signed to the camera, counted as a camera match', () => {
    const withLetters = { situations: ['letter-a', 'letter-b', 'letter-c', 'letter-d', 'greetings-1'].map(scene), spellWords: [] };
    const port = lessons(() => 0.5, withLetters);
    let run = port.startLesson('letters', 1)!;
    const toScenario = () => {
      while (run.step && run.step.kind !== 'SITUATION') {
        if (run.step.kind === 'MATCH_PAIRS') for (const id of run.step.leftIds) port.matchPair(id, id);
        else if (run.step.kind === 'SIGN_IT') port.recordCameraMatch();
        else if (run.step.kind !== 'INTRO' && 'signId' in run.step) port.answerStep(run.step.signId);
        run = port.continueLesson();
      }
    };
    toScenario();
    expect(run).toMatchObject({ step: { kind: 'SITUATION' }, cameraAnswer: true });
    const camerasBefore = run.score.cameraMatches;
    run = port.recordCameraMatch();
    expect(run.answer).toEqual({ choiceId: run.sign!.id, correct: true });
    expect(run.cameraAnswer).toBe(false); // answered: nothing more to sign
    expect(run.score.cameraMatches).toBe(camerasBefore + 1);

    const greetings = lessons(() => 0.5, withLetters);
    run = greetings.startLesson('greetings', 1)!;
    while (run.step && run.step.kind !== 'SITUATION') {
      if (run.step.kind === 'MATCH_PAIRS') for (const id of run.step.leftIds) greetings.matchPair(id, id);
      else if (run.step.kind !== 'INTRO' && 'signId' in run.step) greetings.answerStep(run.step.signId);
      run = greetings.continueLesson();
    }
    expect(run.cameraAnswer).toBe(false); // a self-check sign: card pick only
    expect(() => greetings.recordCameraMatch()).toThrow('NOT_A_SIGN_IT');
  });

  it('rejects invalid lesson content', () => {
    expect(() => lessons(() => 0.5, { situations: 'none' }).startLesson('greetings', 1)).toThrow('INVALID_LESSON_CONTENT');
  });
});

describe('LessonQuizPort — bonus spelling round', () => {
  type Port = ReturnType<typeof lessons>;
  const finishLesson = (port: Port) => {
    let run = port.startLesson('letters', 1)!;
    while (!run.finished) {
      const step = run.step!;
      if (step.kind === 'MATCH_PAIRS') for (const id of step.leftIds) port.matchPair(id, id);
      else if (step.kind === 'SIGN_IT') port.recordCameraMatch();
      else if (step.kind !== 'INTRO' && 'signId' in step) port.answerStep(step.signId);
      run = port.continueLesson();
    }
  };

  it('adds a bonus round after an alphabet module, opened by finishing its last lesson', () => {
    const port = lessons();
    expect(port.listLessons('letters')).toEqual([
      { number: 1, signCount: 4, signIds: ['letter-a', 'letter-b', 'letter-c', 'letter-d'], available: true, completed: false, bonus: false, stage: 0 },
      { number: 2, signCount: 2, signIds: [], available: false, completed: false, bonus: true, stage: 0 }, // two words
    ]);
    expect(port.startLesson('letters', 2)).toBeUndefined();
    finishLesson(port);
    expect(port.listLessons('letters')[1]).toMatchObject({ available: true, bonus: true });
  });

  it('spells each word tile by tile; a wrong tile is counted and the word asked again', () => {
    const port = lessons();
    finishLesson(port);
    const run = port.startLesson('letters', 2)!;
    expect(run).toMatchObject({ bonus: true, stepCount: 2, spell: { spelledCount: 0, mistakes: 0, lastTry: null }, situation: null });
    const step = run.step as Extract<NonNullable<typeof run.step>, { kind: 'SPELL_WORD' }>;
    expect(run.sign?.id).toBe(step.letterIds[0]); // the letter to sign next
    expect(run.options.map((o) => o.id)).toEqual(step.tileIds);
    const wrong = step.tileIds.find((id) => id !== step.letterIds[0])!;
    expect(port.spellLetter(wrong).spell).toEqual({ spelledCount: 0, mistakes: 1, lastTry: { letterId: wrong, correct: false } });
    expect(port.spellLetter(step.letterIds[0]).spell).toMatchObject({ spelledCount: 1, lastTry: { correct: true } });
    expect(() => port.continueLesson()).toThrow('ANSWER_REQUIRED');
    expect(port.recordCameraMatch().spell?.spelledCount).toBe(2); // the camera signs the next letter
    expect(port.spellLetter(step.letterIds[2])).toMatchObject({ answer: { correct: false }, stepCount: 3, sign: null });
    expect(port.spellLetter(step.letterIds[0]).spell?.spelledCount).toBe(3); // a spelled word stays spelled
  });

  it('finishes the bonus round once every word is spelled right', () => {
    const port = lessons();
    finishLesson(port);
    let run = port.startLesson('letters', 2)!;
    while (!run.finished) {
      if (run.step?.kind === 'SPELL_WORD') for (const id of run.step.letterIds) port.spellLetter(id);
      run = port.continueLesson();
    }
    expect(run.score).toMatchObject({ correct: 2, total: 2 });
    expect(port.listLessons('letters')[1].completed).toBe(true);
  });

  it('refuses a letter outside a spelling step', () => {
    const port = lessons();
    port.startLesson('letters', 1);
    expect(() => port.spellLetter('letter-a')).toThrow('NOT_A_SPELL_WORD');
  });

  it('has no bonus round for modules without a word list', () => {
    expect(lessons().listLessons('phrases').some((l) => l.bonus)).toBe(false);
  });
});

describe('LessonQuizPort — mascot', () => {
  it('gives the mascot line for an event in either tone', () => {
    const port = lessons();
    expect(port.mascotLine({ kind: 'CORRECT' }, 'CLASSROOM')).toBe('Correct.');
    expect(port.mascotLine({ kind: 'ENVIRONMENT', code: 'LOW_LIGHT' }, 'PINOY')).toBe('Pabuksan naman ng ilaw mo.');
  });
});

describe('LessonQuizPort — module quiz', () => {
  type Port = ReturnType<typeof lessons>;
  const finishLetters = (port: Port) => {
    let run = port.startLesson('letters', 1)!;
    while (!run.finished) {
      const step = run.step!;
      if (step.kind === 'MATCH_PAIRS') for (const id of step.leftIds) port.matchPair(id, id);
      else if (step.kind === 'SIGN_IT') port.recordCameraMatch();
      else if (step.kind !== 'INTRO' && 'signId' in step) port.answerStep(step.signId);
      run = port.continueLesson();
    }
  };
  const asked = (run: { question: { kind: string } | null }) => (run.question && 'signId' in run.question ? (run.question.signId as string) : '');

  it('offers the camera on a scenario question only when the camera can score its answer', () => {
    const scene = (signId: string) => ({ signId, draft: true, pinoy: `Pinoy ${signId}`, classroom: `Classroom ${signId}` });
    const content = { situations: ['letter-a', 'letter-b', 'letter-c', 'letter-d'].map(scene), spellWords: [] };
    const seen: boolean[] = [];
    for (const seed of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const port = lessons(() => seed, content);
      finishLetters(port);
      for (let run = port.startQuiz('letters')!; !run.finished; run = port.continueQuiz()) {
        expect(run.cameraAnswer).toBe(run.question?.kind === 'SITUATION'); // the letters are camera-scorable
        if (run.cameraAnswer) seen.push(true);
        expect(port.answerQuiz(asked(run)).cameraAnswer).toBe(false); // answered: nothing more to sign
      }
    }
    expect(seen.length).toBeGreaterThan(0);
  });

  it('opens once a lesson of the module is done this session', () => {
    const port = lessons();
    expect(port.isQuizAvailable('letters')).toBe(false);
    expect(port.startQuiz('letters')).toBeUndefined();
    finishLetters(port);
    expect(port.isQuizAvailable('letters')).toBe(true);
    expect(port.isQuizAvailable('phrases')).toBe(false);
    expect(port.isQuizAvailable('missing')).toBe(false);
  });

  it('asks each sign of the lessons done once, then shows the score and the missed signs', () => {
    const port = lessons();
    finishLetters(port);
    let run = port.startQuiz('letters')!;
    expect(run).toMatchObject({ moduleSlug: 'letters', index: 0, count: 4, answer: null, finished: false, result: null });
    expect(run.sign?.id).toBe(asked(run));
    expect(() => port.continueQuiz()).toThrow('ANSWER_REQUIRED');
    const missed = asked(run);
    const wrong = run.options.find((o) => o.id !== missed)!.id;
    expect(port.answerQuiz(wrong).answer).toEqual({ choiceId: wrong, correct: false });
    expect(port.answerQuiz(missed).answer?.correct).toBe(false); // the first answer stands
    const seen = [missed];
    for (run = port.continueQuiz(); !run.finished; run = port.continueQuiz()) {
      seen.push(asked(run));
      port.answerQuiz(asked(run));
    }
    expect([...seen].sort()).toEqual(['letter-a', 'letter-b', 'letter-c', 'letter-d']);
    expect(run.result).toMatchObject({ correct: 3, total: 4, missed: [{ id: missed }] });
    expect(() => port.answerQuiz(missed)).toThrow('NOT_A_QUESTION');
  });

  it('draws a new set on retry', () => {
    let r = 0;
    const port = lessons(() => ((r = (r + 0.29) % 1))); // a plain cycle; only needs to differ between draws
    finishLetters(port);
    const order = () => {
      const ids: string[] = [];
      for (let run = port.startQuiz('letters')!; !run.finished; run = port.continueQuiz()) {
        ids.push(`${run.question!.kind}:${asked(run)}`);
        port.answerQuiz(asked(run));
      }
      return ids.join();
    };
    expect(order()).not.toEqual(order());
  });
});

describe('LessonQuizPort — reporting answers to progress', () => {
  type Port = ReturnType<typeof lessons>;
  const play = (port: Port, wrongFirst: boolean, signItByCamera: boolean) => {
    let run = port.startLesson('letters', 1)!;
    let missed = !wrongFirst;
    while (!run.finished) {
      const step = run.step!;
      if (step.kind === 'MATCH_PAIRS') for (const id of step.leftIds) port.matchPair(id, id);
      else if (step.kind === 'SIGN_IT') {
        if (signItByCamera) port.recordCameraMatch();
        else {
          port.useCardPick();
          port.answerStep(step.signId);
        }
      } else if (step.kind !== 'INTRO' && 'signId' in step) {
        port.answerStep(missed ? step.signId : step.optionIds.find((id) => id !== step.signId)!);
        missed = true;
      }
      run = port.continueLesson();
    }
  };
  const signs = (log: string[]) => log.filter((l) => l.startsWith('sign '));

  it('reports every first answer about a sign: card picks as CARD, signing to the camera as CAMERA, wrong ones too', () => {
    const { recorder, log } = spyRecorder();
    play(lessons(undefined, undefined, recorder), true, true);
    const reported = signs(log);
    expect(reported.filter((l) => l.endsWith('CARD false'))).toHaveLength(1);
    expect(reported.filter((l) => l.includes(' CAMERA true'))).toHaveLength(2); // the two "sign it" steps
    expect(reported.every((l) => /^sign letter-[a-d] (CARD|CAMERA) (true|false)$/.test(l))).toBe(true);
    expect(log.at(-1)).toBe('lesson letters 1');
  });

  it('reports a "sign it" answered by card pick as CARD, and never reports matching pairs', () => {
    const { recorder, log } = spyRecorder();
    play(lessons(undefined, undefined, recorder), false, false);
    expect(signs(log).some((l) => l.includes('CAMERA'))).toBe(false);
    expect(signs(log).length).toBeGreaterThan(0);
  });

  it('reports quiz answers once each and the finished quiz as an activity', () => {
    const { recorder, log } = spyRecorder({ letters: [1] });
    const port = lessons(undefined, undefined, recorder);
    let run = port.startQuiz('letters')!;
    for (; !run.finished; run = port.continueQuiz()) {
      const id = (run.question as { signId: string }).signId;
      port.answerQuiz(id);
      port.answerQuiz(id); // the first answer stands: reported once
    }
    port.continueQuiz();
    expect(signs(log)).toHaveLength(4);
    expect(log.filter((l) => l === 'activity QUIZ 4')).toHaveLength(1); // 4 right answers earn 4 Barya
  });
});
