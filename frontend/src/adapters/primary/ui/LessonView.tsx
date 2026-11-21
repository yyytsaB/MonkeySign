import { useEffect, useRef, useState } from 'react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { LessonQuizPort, LessonRun } from '../../../ports/inbound/lessonQuizPort';
import { SignCard } from './SignReference';

export interface LessonViewProps {
  lessons: LessonQuizPort;
  module: LessonModule;
  lessonNumber: number;
  onBack: () => void;
}

const LESSON_DONE = (n: number) => `Lesson ${n} complete — prototype references, pending FSL educator review`;

/** One short lesson: each new sign in turn, then a summary. */
export default function LessonView({ lessons, module, lessonNumber, onBack }: LessonViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const [run, setRun] = useState<LessonRun | undefined>(() => lessons.startLesson(module.slug, lessonNumber));

  useEffect(() => heading.current?.focus(), []);
  // The Continue button goes away on the summary: keep keyboard focus on the way out.
  useEffect(() => {
    if (run?.finished) backButton.current?.focus();
  }, [run?.finished]);

  const title = `Lesson ${lessonNumber} — ${module.titleEnglish}`;
  return (
    <section aria-labelledby="lesson-heading">
      <h2 id="lesson-heading" ref={heading} tabIndex={-1}>
        {run ? title : 'Lesson unavailable'}
      </h2>
      <button type="button" ref={backButton} onClick={onBack}>
        Back to lessons
      </button>
      <p role="status">{run?.finished ? LESSON_DONE(lessonNumber) : ''}</p>
      {!run && <p>This lesson is locked or does not exist. Finish the lesson before it first.</p>}
      {run && !run.finished && run.sign && (
        <>
          <progress aria-label="Lesson progress" value={run.stepIndex + 1} max={run.stepCount} />
          <p>
            Step {run.stepIndex + 1} of {run.stepCount}
          </p>
          <SignCard sign={run.sign} />
          <div className="step-actions">
            <button type="button" onClick={() => setRun(lessons.continueLesson())}>
              Continue
            </button>
          </div>
        </>
      )}
    </section>
  );
}
