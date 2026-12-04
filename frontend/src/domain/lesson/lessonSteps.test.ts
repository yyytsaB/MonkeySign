import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import promptsJson from '../../content/prompts.json';
import type { FslCatalog, FslSignItem } from '../content/catalog.types';
import { validateLessonContent } from './lessonContent';
import { buildLessonPath } from './lessonPath';
import { buildLessonSteps, buildMasterSteps, buildPracticeSteps, buildQuizQuestions, buildSignItSteps, buildSpellSteps, checkAnswer, checkLetter, retryStep, type LessonStep } from './lessonSteps';

const catalog = catalogJson as unknown as FslCatalog;
const { situations: prompts, spellWords } = validateLessonContent(promptsJson);

/** Small seeded generator (mulberry32) so every lesson below is reproducible. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const moduleBySlug = (slug: string) => catalog.modules.find((m) => m.slug === slug)!;
const lessonSigns = (slug: string, n: number) => {
  const module = moduleBySlug(slug);
  const ids = buildLessonPath(module.signs.map((s) => s.id))[n - 1].signIds;
  return { lesson: module.signs.filter((s) => ids.includes(s.id)), pool: module.signs };
};
type Choice = Extract<LessonStep, { optionIds: readonly string[] }>;
type Match = Extract<LessonStep, { kind: 'MATCH_PAIRS' }>;
const choices = (steps: LessonStep[]) => steps.filter((s): s is Choice => 'optionIds' in s);
const matches = (steps: LessonStep[]) => steps.filter((s): s is Match => s.kind === 'MATCH_PAIRS');
const kindsOf = (steps: LessonStep[], kind: Choice['kind'] | 'INTRO') =>
  steps.flatMap((s) => (s.kind === kind && 'signId' in s ? [s.signId] : []));
/** Sign ids a step is about (all of a match's pairs). */
const signsIn = (step: LessonStep) => ('signId' in step ? [step.signId] : 'leftIds' in step ? step.leftIds : step.letterIds);
const pictureOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;

describe('buildLessonSteps', () => {
  it('is reproducible for the same random seed', () => {
    const { lesson, pool } = lessonSigns('alphabet-a-m', 1);
    expect(buildLessonSteps(lesson, pool, seeded(7))).toEqual(buildLessonSteps(lesson, pool, seeded(7)));
  });

  it('introduces the new signs first, in catalog order, then asks about them', () => {
    const { lesson, pool } = lessonSigns('alphabet-a-m', 1);
    const steps = buildLessonSteps(lesson, pool, seeded(1));
    expect(steps.slice(0, 5)).toEqual(['a', 'b', 'c', 'd', 'e'].map((l) => ({ kind: 'INTRO', signId: `alphabet-${l}` })));
    expect(steps.slice(5).every((s) => s.kind !== 'INTRO')).toBe(true);
  });

  it('asks every letter both ways: pick its meaning, then pick its picture', () => {
    const { lesson, pool } = lessonSigns('alphabet-a-m', 2);
    const steps = buildLessonSteps(lesson, pool, seeded(3));
    const ids = lesson.map((s) => s.id);
    expect([...kindsOf(steps, 'PICK_MEANING')].sort()).toEqual(ids);
    expect([...kindsOf(steps, 'PICK_SIGN')].sort()).toEqual(ids);
  });

  it('adds one match-the-pairs step: pictures to meanings for letters, Filipino to English otherwise', () => {
    const letters = lessonSigns('alphabet-a-m', 1);
    const [pictures] = matches(buildLessonSteps(letters.lesson, letters.pool, seeded(2)));
    expect(pictures.withPictures).toBe(true);
    expect(pictures.leftIds).toHaveLength(4); // at most four pairs from the five letters
    expect([...pictures.rightIds].sort()).toEqual([...pictures.leftIds].sort());
    expect(pictures.leftIds.every((id) => letters.lesson.some((s) => s.id === id))).toBe(true);

    const phrases = lessonSigns('common-phrases', 1);
    const [words] = matches(buildLessonSteps(phrases.lesson, phrases.pool, seeded(2)));
    expect(words.withPictures).toBe(false);
    expect([...words.leftIds].sort()).toEqual(['no', 'sorry', 'thank-you', 'yes']); // text needs no media of its own

    const greetings = lessonSigns('everyday-greetings', 1);
    expect(matches(buildLessonSteps(greetings.lesson, greetings.pool, seeded(2)))[0].leftIds).toHaveLength(3);
  });

  it('skips picture choices without four distinct pictures; each phrase with its own video is asked by meaning', () => {
    const { lesson, pool } = lessonSigns('common-phrases', 1); // thank-you, sorry, yes, no
    const steps = buildLessonSteps(lesson, pool, seeded(5));
    expect(kindsOf(steps, 'PICK_SIGN')).toEqual([]); // phrases have videos only, no pictures yet
    expect([...kindsOf(steps, 'PICK_MEANING')].sort()).toEqual(['no', 'sorry', 'thank-you', 'yes']);
  });

  it('never asks about media another sign in the catalog also uses (a shared placeholder)', () => {
    const { lesson, pool } = lessonSigns('everyday-greetings', 1); // hello, good-morning, goodbye
    const everySign = catalog.modules.flatMap((m) => m.signs);
    const goodbye = everySign.find((s) => s.id === 'goodbye')!;
    expect(kindsOf(buildLessonSteps(lesson, pool, seeded(4), everySign), 'PICK_MEANING').sort()).toEqual(['good-morning', 'goodbye', 'hello']);
    const sharing = everySign.map((s) => (s.id === 'sorry' ? { ...s, referenceMedia: goodbye.referenceMedia } : s)); // sorry reuses goodbye's video
    expect(kindsOf(buildLessonSteps(lesson, pool, seeded(4), sharing), 'PICK_MEANING').sort()).toEqual(['good-morning', 'hello']);
  });

  it('ends with two "sign it" camera steps for letters, each with a picture card pick in reserve', () => {
    const { lesson, pool } = lessonSigns('alphabet-a-m', 1);
    const steps = buildLessonSteps(lesson, pool, seeded(6));
    const signIts = steps.filter((s) => s.kind === 'SIGN_IT');
    expect(steps.slice(-2)).toEqual(signIts); // production comes last
    expect(new Set(kindsOf(steps, 'SIGN_IT')).size).toBe(2);
    for (const step of choices(signIts)) expect(step.optionIds).toContain(step.signId);
  });

  it('has no "sign it" steps for signs the camera cannot score', () => {
    for (const slug of ['everyday-greetings', 'common-phrases']) {
      const { lesson, pool } = lessonSigns(slug, 1);
      expect(kindsOf(buildLessonSteps(lesson, pool, seeded(6)), 'SIGN_IT')).toEqual([]);
    }
  });

  it('asks every greeting in its daily-life scenario, with four choices drawn from greetings and phrases', () => {
    const { lesson, pool } = lessonSigns('everyday-greetings', 1);
    const everySign = catalog.modules.flatMap((m) => m.signs);
    const steps = buildLessonSteps(lesson, pool, seeded(4), everySign, prompts);
    const situations = steps.filter((s) => s.kind === 'SITUATION');
    expect(situations.map((s) => ('signId' in s ? s.signId : '')).sort()).toEqual(['good-morning', 'goodbye', 'hello']);
    const prompted = new Set(prompts.map((p) => p.signId));
    for (const step of choices(situations)) {
      expect(step.optionIds).toHaveLength(4); // greetings alone has only three signs
      expect(step.optionIds.every((id) => prompted.has(id))).toBe(true);
      expect(step).toMatchObject({ prompt: prompts.find((p) => p.signId === step.signId) });
    }
  });

  it('has no scenarios for letters or without prompts', () => {
    const letters = lessonSigns('alphabet-a-m', 1);
    expect(buildLessonSteps(letters.lesson, letters.pool, seeded(4), letters.pool, prompts).some((s) => s.kind === 'SITUATION')).toBe(false);
    const phrases = lessonSigns('common-phrases', 1);
    expect(buildLessonSteps(phrases.lesson, phrases.pool, seeded(4)).some((s) => s.kind === 'SITUATION')).toBe(false);
  });

  it('offers fewer options when the module is smaller than four signs', () => {
    const { lesson, pool } = lessonSigns('everyday-greetings', 1);
    const steps = choices(buildLessonSteps(lesson, pool, seeded(9)));
    expect(steps.length).toBeGreaterThan(0); // (scenarios draw from the phrases too: see above)
    for (const step of steps) expect(step.optionIds).toHaveLength(3);
  });

  it('fills options from the lesson first, then from the rest of the module', () => {
    const { lesson, pool } = lessonSigns('alphabet-a-m', 1);
    const ids = new Set(lesson.map((s) => s.id));
    for (const step of choices(buildLessonSteps(lesson, pool, seeded(11)))) {
      expect(step.optionIds.every((id) => ids.has(id))).toBe(true);
    }
  });

  // Every shipped lesson, several seeds: 4 distinct options (or the module size), exactly one correct.
  const cases = catalog.modules.flatMap((m) =>
    buildLessonPath(m.signs.map((s) => s.id)).map((l) => [m.slug, l.number] as const),
  );
  const everySign = catalog.modules.flatMap((m) => m.signs);
  const shared = new Set(['goodbye', 'sorry', 'help', 'please']); // the synthetic placeholder video
  it.each(cases)('builds sound, well-mixed steps for %s lesson %i', (slug, n) => {
    const { lesson, pool } = lessonSigns(slug, n);
    const byId = new Map(everySign.map((s) => [s.id, s]));
    for (const seed of [1, 2, 3, 42, 1234]) {
      const steps = buildLessonSteps(lesson, pool, seeded(seed), everySign, prompts);
      const exercises = steps.filter((s) => s.kind !== 'INTRO');
      // No exercise type three times in a row.
      exercises.forEach((s, i) => i >= 2 && expect([exercises[i - 2].kind, exercises[i - 1].kind, s.kind]).not.toEqual([s.kind, s.kind, s.kind]));
      for (const sign of lesson) {
        const at = (kind: LessonStep['kind']) => steps.findIndex((s) => s.kind === kind && signsIn(s).includes(sign.id));
        // Recognition before recall, with at least one other step in between.
        if (at('PICK_SIGN') >= 0) expect(at('PICK_SIGN') - at('PICK_MEANING')).toBeGreaterThan(1);
        // Every sign in two exercise types; placeholder-media signs can only be matched by their words.
        const types = new Set(exercises.filter((s) => signsIn(s).includes(sign.id)).map((s) => s.kind));
        expect(types.size).toBeGreaterThanOrEqual(shared.has(sign.id) ? 1 : 2);
      }
      for (const step of choices(steps)) {
        expect(step.optionIds).toHaveLength(step.kind === 'SITUATION' ? 4 : Math.min(4, pool.length));
        expect(new Set(step.optionIds).size).toBe(step.optionIds.length);
        expect(step.optionIds.filter((id) => checkAnswer(step, id))).toEqual([step.signId]);
        if (step.kind === 'PICK_SIGN' || step.kind === 'SIGN_IT') {
          const pictures = step.optionIds.map((id) => pictureOf(byId.get(id)!));
          expect(pictures.every(Boolean)).toBe(true);
          expect(new Set(pictures).size).toBe(pictures.length);
        }
      }
    }
  });
});

describe("buildPracticeSteps (a learned lesson's second stage)", () => {
  const everySign = catalog.modules.flatMap((m) => m.signs);
  const practice = (slug: string, n: number, seed: number, withPrompts = true) => {
    const { lesson, pool } = lessonSigns(slug, n);
    return { lesson, steps: buildPracticeSteps(lesson, pool, seeded(seed), everySign, withPrompts ? prompts : []) };
  };

  it('is reproducible for the same random seed, and has no introductions', () => {
    expect(practice('alphabet-a-m', 1, 7).steps).toEqual(practice('alphabet-a-m', 1, 7).steps);
    expect(practice('alphabet-a-m', 1, 7).steps.some((s) => s.kind === 'INTRO')).toBe(false);
  });

  it('letters: each one picked by its picture once, then every letter signed from memory, then one match to close', () => {
    const { lesson, steps } = practice('alphabet-a-m', 1, 3);
    const ids = lesson.map((s) => s.id).sort();
    expect(steps.map((s) => s.kind)).toEqual([...Array(5).fill('PICK_SIGN'), ...Array(5).fill('SIGN_IT'), 'MATCH_PAIRS']);
    expect([...kindsOf(steps, 'PICK_SIGN')].sort()).toEqual(ids);
    expect([...kindsOf(steps, 'SIGN_IT')].sort()).toEqual(ids); // every sign, not just two as in Learn
    for (const step of choices(steps)) expect(step.optionIds).toContain(step.signId); // a picture card pick in reserve
    expect(matches(steps)[0].withPictures).toBe(true);
  });

  it('greetings: each one in its scenario (signable to the camera there), no "sign it" without pictures, a match to close', () => {
    const { steps } = practice('everyday-greetings', 1, 4);
    expect(steps.map((s) => s.kind)).toEqual(['SITUATION', 'SITUATION', 'SITUATION', 'MATCH_PAIRS']);
    expect([...kindsOf(steps, 'SITUATION')].sort()).toEqual(['good-morning', 'goodbye', 'hello']);
  });

  it('without a scenario or a picture, recalls by meaning', () => {
    const { steps } = practice('common-phrases', 1, 5, false); // thank-you, sorry, yes, no
    expect([...kindsOf(steps, 'PICK_MEANING')].sort()).toEqual(['no', 'sorry', 'thank-you', 'yes']);
    expect([...matches(steps)[0].leftIds].sort()).toEqual(['no', 'sorry', 'thank-you', 'yes']);
  });

  // Every shipped lesson, several seeds: every option list holds its answer once, among distinct options.
  it.each(catalog.modules.flatMap((m) => buildLessonPath(m.signs.map((s) => s.id)).map((l) => [m.slug, l.number] as const)))(
    '%s lesson %i: well-formed options on every seed',
    (slug, n) => {
      for (let seed = 0; seed < 20; seed++) {
        for (const step of choices(practice(slug, n, seed).steps)) {
          expect(new Set(step.optionIds).size).toBe(step.optionIds.length);
          expect(step.optionIds.filter((id) => id === step.signId)).toHaveLength(1);
        }
      }
    },
  );
});

describe("buildMasterSteps (a lesson's third stage: the challenge)", () => {
  const everySign = catalog.modules.flatMap((m) => m.signs);
  const master = (slug: string, n: number, seed: number) => {
    const { lesson, pool } = lessonSigns(slug, n);
    return { lesson, steps: buildMasterSteps(lesson, pool, seeded(seed), everySign, prompts) };
  };
  const optionsFor = (steps: LessonStep[], kind: Choice['kind'], signId: string) =>
    [...choices(steps).find((s) => s.kind === kind && s.signId === signId)!.optionIds].sort();

  it('is reproducible, with no introductions and no match (nothing to lean on)', () => {
    expect(master('alphabet-a-m', 1, 7).steps).toEqual(master('alphabet-a-m', 1, 7).steps);
    expect(master('alphabet-a-m', 1, 7).steps.some((s) => s.kind === 'INTRO' || s.kind === 'MATCH_PAIRS')).toBe(false);
  });

  it('letters: each picked by its picture once, then every letter signed from memory', () => {
    const { lesson, steps } = master('alphabet-a-m', 1, 3);
    const ids = lesson.map((s) => s.id).sort();
    expect(steps.map((s) => s.kind)).toEqual([...Array(5).fill('PICK_SIGN'), ...Array(5).fill('SIGN_IT')]);
    expect([...kindsOf(steps, 'PICK_SIGN')].sort()).toEqual(ids);
    expect([...kindsOf(steps, 'SIGN_IT')].sort()).toEqual(ids);
  });

  it('offers look-alikes: the three pictured signs whose target poses are closest, from any module', () => {
    const am = master('alphabet-a-m', 1, 3).steps;
    for (const kind of ['PICK_SIGN', 'SIGN_IT'] as const) {
      expect(optionsFor(am, kind, 'alphabet-a')).toEqual(['alphabet-a', 'alphabet-m', 'alphabet-n', 'alphabet-s']);
    }
    expect(optionsFor(master('alphabet-n-z', 1, 3).steps, 'PICK_SIGN', 'alphabet-r')).toEqual(['alphabet-h', 'alphabet-r', 'alphabet-u', 'alphabet-v']);
  });

  it('greetings: each one in its scenario; no picture picks or "sign it" without pictures', () => {
    expect(master('everyday-greetings', 1, 4).steps.map((s) => s.kind)).toEqual(['SITUATION', 'SITUATION', 'SITUATION']);
  });

  it.each(catalog.modules.flatMap((m) => buildLessonPath(m.signs.map((s) => s.id)).map((l) => [m.slug, l.number] as const)))(
    '%s lesson %i: four distinct options (or the module size), the answer once, on every seed',
    (slug, n) => {
      for (let seed = 0; seed < 20; seed++) {
        for (const step of choices(master(slug, n, seed).steps)) {
          expect(new Set(step.optionIds).size).toBe(step.optionIds.length);
          expect(step.optionIds.filter((id) => id === step.signId)).toHaveLength(1);
        }
      }
    },
  );
});

describe('buildSpellSteps', () => {
  const letters = catalog.modules.slice(0, 2).flatMap((m) => m.signs); // every letter, A–Z
  const words = spellWords.find((l) => l.moduleSlug === 'alphabet-n-z')!.words;
  type Spell = Extract<LessonStep, { kind: 'SPELL_WORD' }>;
  const build = (seed: number, from: readonly FslSignItem[] = letters) => buildSpellSteps(words, from, seeded(seed)) as Spell[];

  it('asks every word once, in a seeded order, spelled letter by letter', () => {
    expect(build(5)).toEqual(build(5));
    expect(build(5).map((s) => s.word).sort()).toEqual([...words].sort());
    const umay = build(5).find((s) => s.word === 'UMAY')!;
    expect(umay.letterIds).toEqual(['alphabet-u', 'alphabet-m', 'alphabet-a', 'alphabet-y']);
  });

  it('offers each letter of the word once as a picture tile, plus up to three other taught letters', () => {
    for (const step of build(9)) {
      const own = new Set(step.letterIds);
      expect(new Set(step.tileIds).size).toBe(step.tileIds.length);
      expect([...own].every((id) => step.tileIds.includes(id))).toBe(true);
      expect(step.tileIds.length).toBe(own.size + 3);
    }
  });

  it('skips a word whose letters are not all available', () => {
    const aToM = catalog.modules[0].signs;
    expect((buildSpellSteps(['UMAY', 'LALA'], aToM, seeded(1)) as Spell[]).map((s) => s.word)).toEqual(['LALA']);
  });

  it('checks the next letter only', () => {
    const [step] = build(2);
    expect(checkLetter(step, 0, step.letterIds[0])).toBe(true);
    expect(checkLetter(step, 1, step.letterIds[0])).toBe(step.letterIds[1] === step.letterIds[0]);
    expect(checkLetter(step, step.letterIds.length, step.letterIds[0])).toBe(false);
  });
});

describe('checkAnswer', () => {
  it('accepts only the asked sign, and never an introduction', () => {
    const step: LessonStep = { kind: 'PICK_MEANING', signId: 'a', optionIds: ['b', 'a', 'c', 'd'] };
    expect(checkAnswer(step, 'a')).toBe(true);
    expect(checkAnswer(step, 'b')).toBe(false);
    expect(checkAnswer({ ...step, kind: 'SIGN_IT' }, 'a')).toBe(true); // its card pick
    expect(checkAnswer({ kind: 'INTRO', signId: 'a' }, 'a')).toBe(false);
  });
});

describe('retryStep', () => {
  it('asks a missed choice again with its options in a new order', () => {
    const step: LessonStep = { kind: 'PICK_SIGN', signId: 'a', optionIds: ['a', 'b', 'c', 'd'] };
    const again = retryStep(step, seeded(3));
    expect(again).toMatchObject({ kind: 'PICK_SIGN', signId: 'a' });
    expect(again).toEqual(retryStep(step, seeded(3))); // reproducible
    expect([...(again as typeof step).optionIds].sort()).toEqual(['a', 'b', 'c', 'd']);
    expect([0.1, 0.5, 0.9].some((r) => retryStep(step, () => r) !== step)).toBe(true);
  });

  it('reshuffles the tiles of a missed word, keeping its spelling', () => {
    const step: LessonStep = { kind: 'SPELL_WORD', word: 'EME', letterIds: ['e', 'm', 'e'], tileIds: ['e', 'm', 'a', 'b', 'c'] };
    const again = retryStep(step, seeded(4)) as typeof step;
    expect(again.letterIds).toEqual(['e', 'm', 'e']);
    expect([...again.tileIds].sort()).toEqual(['a', 'b', 'c', 'e', 'm']);
  });

  it('reshuffles both columns of a missed match', () => {
    const step: LessonStep = { kind: 'MATCH_PAIRS', leftIds: ['a', 'b', 'c'], rightIds: ['c', 'a', 'b'], withPictures: false };
    const again = retryStep(step, seeded(8)) as typeof step;
    expect(again.withPictures).toBe(false);
    expect([...again.leftIds].sort()).toEqual(['a', 'b', 'c']);
    expect([...again.rightIds].sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('buildSignItSteps', () => {
  it('asks up to the given number of camera-scorable signs, reproducibly, each with four module options', () => {
    const letters = moduleBySlug('alphabet-a-m').signs;
    const steps = buildSignItSteps(letters, seeded(4), 4) as Choice[];
    expect(steps).toEqual(buildSignItSteps(letters, seeded(4), 4));
    expect(steps).toHaveLength(4);
    expect(new Set(steps.map((s) => s.signId)).size).toBe(4);
    for (const s of steps) {
      expect(s.kind).toBe('SIGN_IT');
      expect(s.optionIds).toHaveLength(4);
      expect(s.optionIds).toContain(s.signId);
      expect(s.optionIds.every((id) => letters.some((l) => l.id === id))).toBe(true);
    }
  });

  it('asks every camera sign: in Everyday Greetings, Hello, Good Morning and (since Dec 4) Goodbye', () => {
    const greetings = moduleBySlug('everyday-greetings').signs;
    expect(buildSignItSteps(greetings, seeded(1), 4).map((s) => ('signId' in s ? s.signId : '')).sort()).toEqual(['good-morning', 'goodbye', 'hello']);
  });
});

describe('buildQuizQuestions', () => {
  const everySign = catalog.modules.flatMap((m) => m.signs);
  type Q = Choice;
  const quiz = (slug: string, pool: readonly FslSignItem[], seed: number) =>
    buildQuizQuestions(pool, moduleBySlug(slug).signs, seeded(seed), everySign, prompts) as Q[];

  it('asks up to a given number of signs (the Daily Review asks ten)', () => {
    const module = moduleBySlug('alphabet-a-m').signs;
    expect(buildQuizQuestions(module, module, seeded(3), everySign, prompts, 10)).toHaveLength(10);
  });

  it('asks up to eight signs once each, only from the pool, reproducibly', () => {
    const module = moduleBySlug('alphabet-a-m').signs;
    const questions = quiz('alphabet-a-m', module, 3);
    expect(questions).toEqual(quiz('alphabet-a-m', module, 3));
    expect(questions).toHaveLength(8);
    expect(new Set(questions.map((q) => q.signId)).size).toBe(8);
    const lesson1 = lessonSigns('alphabet-a-m', 1).lesson;
    const small = quiz('alphabet-a-m', lesson1, 3);
    expect(small.map((q) => q.signId).sort()).toEqual(lesson1.map((s) => s.id)); // five signs: five questions
  });

  it('mixes question types, with one correct option among distinct ones', () => {
    const letters = quiz('alphabet-a-m', moduleBySlug('alphabet-a-m').signs, 5);
    expect(new Set(letters.map((q) => q.kind))).toEqual(new Set(['PICK_MEANING', 'PICK_SIGN']));
    const phrases = quiz('common-phrases', moduleBySlug('common-phrases').signs, 5);
    expect(phrases.some((q) => q.kind === 'SITUATION')).toBe(true);
    for (const q of [...letters, ...phrases]) {
      expect(q.optionIds).toHaveLength(4);
      expect(new Set(q.optionIds).size).toBe(4);
      expect(q.optionIds.filter((id) => checkAnswer(q, id))).toEqual([q.signId]);
    }
  });

  it('always tests the sign itself, never a Filipino-to-English word translation', () => {
    for (const slug of ['alphabet-a-m', 'alphabet-n-z', 'everyday-greetings', 'common-phrases']) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const kinds = quiz(slug, moduleBySlug(slug).signs, seed).map((q) => q.kind as string);
        expect(kinds.filter((k) => !['SITUATION', 'PICK_SIGN', 'PICK_MEANING'].includes(k))).toEqual([]);
      }
    }
  });

  // Help and Please made to reuse Sorry's video: a shared placeholder is never shown as the question.
  const sorryMedia = everySign.find((s) => s.id === 'sorry')!.referenceMedia;
  const sharing = everySign.map((s) => (['help', 'please'].includes(s.id) ? { ...s, referenceMedia: sorryMedia } : s));
  const sharingPhrases = sharing.filter((s) => s.category === 'COMMON_PHRASES');

  it('without scenarios, asks every phrase with its own video by meaning', () => {
    const phrases = moduleBySlug('common-phrases').signs;
    const questions = buildQuizQuestions(phrases, phrases, seeded(2), everySign, []) as Q[]; // no scenarios at all
    expect(questions.map((q) => q.signId).sort()).toEqual(['help', 'no', 'please', 'sorry', 'thank-you', 'understand', 'yes']);
    expect(questions.every((q) => q.kind === 'PICK_MEANING')).toBe(true);
  });

  it('leaves out a sign with no fair question (no scenario, no picture, only shared placeholder media)', () => {
    const questions = buildQuizQuestions(sharingPhrases, sharingPhrases, seeded(2), sharing, []) as Q[];
    expect(questions.map((q) => q.signId).sort()).toEqual(['no', 'thank-you', 'understand', 'yes']);
  });

  it('never shows placeholder media as the question', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      for (const q of buildQuizQuestions(sharingPhrases, sharingPhrases, seeded(seed), sharing, prompts) as Q[]) {
        if (['sorry', 'help', 'please'].includes(q.signId)) expect(q.kind).not.toBe('PICK_MEANING');
      }
    }
  });
});

describe('lesson scenarios', () => {
  it('the Help me scenario asks for help, as the recorded sign moves toward the signer', () => {
    const help = prompts.find((p) => p.signId === 'help')!;
    expect(help).toMatchObject({ draft: false, classroom: expect.stringMatching(/Ask for help\.$/) });
    expect(help.classroom).not.toMatch(/Offer help/);
  });
});
