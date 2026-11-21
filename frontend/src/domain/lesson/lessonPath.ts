/** One short lesson of a module: a numbered slice of its signs, in catalog order. */
export interface Lesson {
  number: number;
  signIds: readonly string[];
}

/** One screen of a lesson. M3a starts with introductions; exercises join in later slices. */
export type LessonStep = { kind: 'INTRO'; signId: string };

/**
 * Splits a module's signs into as few lessons as possible of at most `maxSize` signs, balanced so sizes
 * differ by at most one (13 -> 5/4/4, 7 -> 4/3) and earlier lessons are never the smaller ones.
 */
export function buildLessonPath(signIds: readonly string[], maxSize = 5): Lesson[] {
  if (!Number.isInteger(maxSize) || maxSize < 1) throw new RangeError('INVALID_LESSON_SIZE');
  const count = Math.ceil(signIds.length / maxSize);
  const lessons: Lesson[] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const size = Math.floor(signIds.length / count) + (i < signIds.length % count ? 1 : 0);
    lessons.push({ number: i + 1, signIds: signIds.slice(start, start + size) });
    start += size;
  }
  return lessons;
}

/** Lesson 1 is always open; each later lesson opens once the lesson before it is done. */
export const isLessonAvailable = (lessonNumber: number, completed: ReadonlySet<number>): boolean =>
  lessonNumber === 1 || completed.has(lessonNumber - 1);

/** The screens of a lesson, in order. */
export const buildLessonSteps = (signIds: readonly string[]): LessonStep[] => signIds.map((signId) => ({ kind: 'INTRO', signId }));
