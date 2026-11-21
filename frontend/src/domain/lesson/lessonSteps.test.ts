import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import type { FslCatalog, FslSignItem } from '../content/catalog.types';
import { buildLessonPath } from './lessonPath';
import { buildLessonSteps, checkAnswer, retryStep, type LessonStep } from './lessonSteps';

const catalog = catalogJson as unknown as FslCatalog;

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
const choices = (steps: LessonStep[]) =>
  steps.filter((s): s is Choice => s.kind === 'PICK_MEANING' || s.kind === 'PICK_SIGN' || s.kind === 'SIGN_IT');
const matches = (steps: LessonStep[]) => steps.filter((s): s is Match => s.kind === 'MATCH_PAIRS');
const kindsOf = (steps: LessonStep[], kind: Choice['kind'] | 'INTRO') =>
  steps.flatMap((s) => (s.kind === kind && 'signId' in s ? [s.signId] : []));
/** Sign ids a step is about (all of a match's pairs). */
const signsIn = (step: LessonStep) => ('signId' in step ? [step.signId] : step.leftIds);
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

  it('skips picture choices without four distinct pictures, and questions about shared placeholder media', () => {
    const { lesson, pool } = lessonSigns('common-phrases', 1); // thank-you, sorry (placeholder), yes, no
    const steps = buildLessonSteps(lesson, pool, seeded(5));
    expect(kindsOf(steps, 'PICK_SIGN')).toEqual([]); // phrases have videos only, no pictures yet
    expect([...kindsOf(steps, 'PICK_MEANING')].sort()).toEqual(['no', 'thank-you', 'yes']);
  });

  it('never asks about media another sign in the catalog also uses (the synthetic placeholder)', () => {
    const { lesson, pool } = lessonSigns('everyday-greetings', 1); // goodbye shares the placeholder with phrases
    const everySign = catalog.modules.flatMap((m) => m.signs);
    expect(kindsOf(buildLessonSteps(lesson, pool, seeded(4), everySign), 'PICK_MEANING').sort()).toEqual(['good-morning', 'hello']);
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

  it('offers fewer options when the module is smaller than four signs', () => {
    const { lesson, pool } = lessonSigns('everyday-greetings', 1);
    const steps = choices(buildLessonSteps(lesson, pool, seeded(9)));
    expect(steps.length).toBeGreaterThan(0);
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
    const byId = new Map(pool.map((s) => [s.id, s]));
    for (const seed of [1, 2, 3, 42, 1234]) {
      const steps = buildLessonSteps(lesson, pool, seeded(seed), everySign);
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
        expect(step.optionIds).toHaveLength(Math.min(4, pool.length));
        expect(new Set(step.optionIds).size).toBe(step.optionIds.length);
        expect(step.optionIds.filter((id) => checkAnswer(step, id))).toEqual([step.signId]);
        if (step.kind !== 'PICK_MEANING') {
          const pictures = step.optionIds.map((id) => pictureOf(byId.get(id)!));
          expect(pictures.every(Boolean)).toBe(true);
          expect(new Set(pictures).size).toBe(pictures.length);
        }
      }
    }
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

  it('reshuffles both columns of a missed match', () => {
    const step: LessonStep = { kind: 'MATCH_PAIRS', leftIds: ['a', 'b', 'c'], rightIds: ['c', 'a', 'b'], withPictures: false };
    const again = retryStep(step, seeded(8)) as typeof step;
    expect(again.withPictures).toBe(false);
    expect([...again.leftIds].sort()).toEqual(['a', 'b', 'c']);
    expect([...again.rightIds].sort()).toEqual(['a', 'b', 'c']);
  });
});
