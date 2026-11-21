import { describe, expect, it } from 'vitest';
import { buildLessonPath, buildLessonSteps, isLessonAvailable } from './lessonPath';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `s${i + 1}`);
const sizes = (n: number, max?: number) => buildLessonPath(ids(n), max).map((l) => l.signIds.length);

describe('buildLessonPath', () => {
  it('splits a module into balanced lessons of at most five signs, in catalog order', () => {
    expect(sizes(13)).toEqual([5, 4, 4]); // FSL Alphabet A–M
    expect(sizes(7)).toEqual([4, 3]); // Common Phrases
    expect(sizes(3)).toEqual([3]); // Everyday Greetings
    expect(sizes(5)).toEqual([5]);
    expect(sizes(6)).toEqual([3, 3]);
    expect(buildLessonPath(ids(7)).map((l) => [l.number, l.signIds])).toEqual([
      [1, ['s1', 's2', 's3', 's4']],
      [2, ['s5', 's6', 's7']],
    ]);
  });

  it('returns no lessons for an empty module', () => {
    expect(buildLessonPath([])).toEqual([]);
  });

  it.each([0, -1, 2.5, Number.NaN])('rejects a lesson size of %s', (max) => {
    expect(() => buildLessonPath(ids(3), max)).toThrow('INVALID_LESSON_SIZE');
  });
});

describe('isLessonAvailable', () => {
  it('opens Lesson 1, and each later lesson once the one before it is done', () => {
    expect(isLessonAvailable(1, new Set())).toBe(true);
    expect(isLessonAvailable(2, new Set())).toBe(false);
    expect(isLessonAvailable(2, new Set([1]))).toBe(true);
    expect(isLessonAvailable(3, new Set([1]))).toBe(false);
  });
});

describe('buildLessonSteps', () => {
  it('introduces each new sign once, in order', () => {
    expect(buildLessonSteps(['s1', 's2'])).toEqual([
      { kind: 'INTRO', signId: 's1' },
      { kind: 'INTRO', signId: 's2' },
    ]);
  });
});
