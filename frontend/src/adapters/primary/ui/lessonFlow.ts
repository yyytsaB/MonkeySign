import type { LessonSummary } from '../../../ports/inbound/lessonQuizPort';

/**
 * A lesson still to work on (user decision after the HCI demo, Dec 4: guide, don't lock): open and not yet mastered;
 * a bonus round (one stage) until it is done. "Up next" everywhere is the first of these, at its next stage, while the
 * lessons after it stay open.
 */
export const unfinished = (l: LessonSummary): boolean => l.available && (l.bonus ? !l.completed : l.stage < 3);

/** The stage a started lesson goes on to (spec 010): Practice once learned, Master once practised; null otherwise. */
export const nextStageName = (l: Pick<LessonSummary, 'bonus' | 'stage'>): 'Practice' | 'Master' | null =>
  l.bonus ? null : l.stage === 1 ? 'Practice' : l.stage === 2 ? 'Master' : null;
