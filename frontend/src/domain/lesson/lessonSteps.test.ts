import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import type { FslCatalog, FslSignItem } from '../content/catalog.types';
import { buildLessonPath } from './lessonPath';
import { buildLessonSteps, checkAnswer, type LessonStep } from './lessonSteps';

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
type Choice = Exclude<LessonStep, { kind: 'INTRO' }>;
const choices = (steps: LessonStep[]) => steps.filter((s): s is Choice => s.kind !== 'INTRO');
const kindsOf = (steps: LessonStep[], kind: LessonStep['kind']) => steps.filter((s) => s.kind === kind).map((s) => s.signId);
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
    const lastMeaning = steps.map((s) => s.kind).lastIndexOf('PICK_MEANING');
    expect(steps.findIndex((s) => s.kind === 'PICK_SIGN')).toBeGreaterThan(lastMeaning); // recognition before recall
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
  it.each(cases)('builds sound choice steps for %s lesson %i', (slug, n) => {
    const { lesson, pool } = lessonSigns(slug, n);
    const byId = new Map(pool.map((s) => [s.id, s]));
    for (const seed of [1, 2, 3, 42, 1234]) {
      for (const step of choices(buildLessonSteps(lesson, pool, seeded(seed)))) {
        expect(step.optionIds).toHaveLength(Math.min(4, pool.length));
        expect(new Set(step.optionIds).size).toBe(step.optionIds.length);
        expect(step.optionIds.filter((id) => checkAnswer(step, id))).toEqual([step.signId]);
        if (step.kind === 'PICK_SIGN') {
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
    expect(checkAnswer({ kind: 'INTRO', signId: 'a' }, 'a')).toBe(false);
  });
});
