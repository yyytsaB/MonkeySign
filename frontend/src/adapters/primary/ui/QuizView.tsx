import { useEffect, useRef, useState } from 'react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { LessonQuizPort, QuizRun } from '../../../ports/inbound/lessonQuizPort';
import { ChoiceExercise } from './ChoiceExercise';

export interface QuizViewProps {
  lessons: LessonQuizPort;
  module: LessonModule;
  tone: MascotTone;
  onBack: () => void;
  /** Leaves the quiz for this sign's card on the module page. */
  onReview: (signId: string) => void;
}

const resultLine = ({ correct, total }: NonNullable<QuizRun['result']>) =>
  `${correct} of ${total} correct — prototype quiz, not a verified FSL result`;
const feedback = ({ answer, sign }: QuizRun) =>
  answer ? (answer.correct ? 'Correct' : `Incorrect — the answer is ${sign?.englishMeaning}`) : '';

/** A module quiz: one card-pick question per sign of the lessons done, then the score and signs to review. */
export default function QuizView({ lessons, module, tone, onBack, onReview }: QuizViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  // null until started; undefined while the quiz is locked. Started in an effect (StrictMode runs initializers twice).
  const [run, setRun] = useState<QuizRun | undefined | null>(null);
  useEffect(() => setRun(lessons.startQuiz(module.slug)), [lessons, module.slug]);

  // Focus: the question on each new one (Retry starts again at 0), Continue once answered, the result at the end.
  const questionKey = run?.question ? `${run.index}:${run.question.kind}:${'signId' in run.question ? run.question.signId : ''}` : null;
  useEffect(() => {
    if (questionKey) prompt.current?.focus();
    else if (run === undefined) heading.current?.focus();
  }, [questionKey, run]);
  useEffect(() => {
    if (run?.answer) continueButton.current?.focus();
  }, [run?.answer]);
  useEffect(() => {
    if (run?.finished) resultHeading.current?.focus();
  }, [run?.finished]);

  return (
    <section aria-labelledby="quiz-heading">
      <h2 id="quiz-heading" ref={heading} tabIndex={-1}>
        {run === undefined ? 'Quiz unavailable' : `Module quiz — ${module.titleEnglish}`}
      </h2>
      <button type="button" onClick={onBack}>
        Back to lessons
      </button>
      {run === undefined && <p>Finish a lesson of this module first.</p>}
      {run?.question && run.sign && (
        <>
          <progress aria-label="Quiz progress" value={run.index + 1} max={run.count} />
          <p>
            Question {run.index + 1} of {run.count}
          </p>
          <ChoiceExercise
            step={run.question}
            sign={run.sign}
            options={run.options}
            answer={run.answer}
            situation={run.situation}
            tone={tone}
            promptRef={prompt}
            onAnswer={(id) => setRun(lessons.answerQuiz(id))}
          />
        </>
      )}
      {run?.result && (
        <>
          <h3 ref={resultHeading} tabIndex={-1}>
            Quiz result
          </h3>
          {run.result.missed.length > 0 && (
            <>
              <p>Signs to review:</p>
              <ul>
                {run.result.missed.map((sign) => (
                  <li key={sign.id}>
                    <button type="button" onClick={() => onReview(sign.id)}>
                      Review {sign.englishMeaning}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button type="button" onClick={() => setRun(lessons.startQuiz(module.slug))}>
            Retry quiz
          </button>
        </>
      )}
      {run && (
        <div className="step-actions">
          <p role="status">{run.result ? resultLine(run.result) : feedback(run)}</p>
          {run.answer && !run.finished && (
            <button type="button" ref={continueButton} onClick={() => setRun(lessons.continueQuiz())}>
              Continue
            </button>
          )}
        </div>
      )}
    </section>
  );
}
