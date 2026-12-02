import type { LessonSummary } from '../../../ports/inbound/lessonQuizPort';

/** A done lesson's stage in words (spec 010): what comes next, or Mastered (a bonus round is simply Done). */
export const STAGE_NOTE: Record<LessonSummary['stage'], string> = { 0: 'Done', 1: 'Practice next', 2: 'Master next', 3: 'Mastered' };

/** The ring's three arcs (Learn, Practice, Master), clockwise from the top, with a gap between them. */
const ARCS = [0, 1, 2].map((i) => {
  const at = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(50 + 46 * Math.cos(a)).toFixed(2)} ${(50 + 46 * Math.sin(a)).toFixed(2)}`;
  };
  return `M ${at(i * 120 + 9)} A 46 46 0 0 1 ${at(i * 120 + 111)}`;
});

/**
 * A done lesson's ring around its path node (spec 010): a third fills per stage, all gold once mastered. Decoration:
 * the stage is also in words beside the node.
 */
export function StageRing({ stage }: { stage: number }) {
  return (
    <svg className={`stage-ring${stage >= 3 ? ' is-mastered' : ''}`} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {ARCS.map((d, i) => (
        <path key={d} d={d} className={i < stage ? 'is-filled' : undefined} />
      ))}
    </svg>
  );
}
