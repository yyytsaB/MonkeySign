import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { ReviewRun } from '../../../ports/inbound/dailyReviewPort';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { ChoiceExercise } from './ChoiceExercise';
import { LessonCamera, type CameraTarget } from './LessonCamera';

/** Where the questions come from: a module quiz or the Daily Review (memoized by the caller: a new one restarts). */
export interface QuizSource {
  start(): ReviewRun | undefined;
  answer(choiceId: string): ReviewRun;
  next(): ReviewRun;
}

export interface QuizViewProps {
  source: QuizSource;
  /** "Module quiz — FSL Alphabet: A–M", "Daily Review". */
  title: string;
  /** Shown when there is nothing to ask. */
  unavailableText: string;
  backLabel: string;
  retryLabel: string;
  /** Names the result, e.g. "prototype quiz". */
  resultLabel: string;
  /** Camera checks for scenario answers the camera can score (the lessons' practice session). */
  practice: PracticeSessionPort;
  cameraVideo: RefObject<HTMLVideoElement | null>;
  tone: MascotTone;
  onBack: () => void;
  /** Leaves for this sign's card on the module page (module quiz only; elsewhere missed signs are listed). */
  onReview?: (signId: string) => void;
}

const feedback = ({ answer, sign }: ReviewRun) =>
  answer ? (answer.correct ? 'Correct' : `Incorrect — the answer is ${sign?.englishMeaning}`) : '';

/** A quiz: one card-pick question per sign (or the camera, where it can score), then the score and signs to review. */
export default function QuizView(props: QuizViewProps) {
  const { source, title, unavailableText, backLabel, retryLabel, resultLabel, practice, cameraVideo, tone, onBack, onReview } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  // null until started; undefined while the quiz is locked. Started in an effect (StrictMode runs initializers twice).
  const [run, setRun] = useState<ReviewRun | undefined | null>(null);
  useEffect(() => setRun(source.start()), [source]);
  // A scenario the learner chose to sign to the camera (by question index), instead of picking a card.
  const [signingIndex, setSigningIndex] = useState<number | null>(null);
  const cameraTarget: CameraTarget | null =
    run?.cameraAnswer && run.sign && signingIndex === run.index ? { sign: run.sign, purpose: 'SIGN_IT' } : null;
  const askedId = run?.sign?.id;
  // Signing the scenario's answer sign is the correct answer. Stable while the question lasts.
  const matched = useCallback(() => {
    if (askedId) setRun(source.answer(askedId));
  }, [source, askedId]);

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
        {run === undefined ? `${title} unavailable` : title}
      </h2>
      <button type="button" onClick={onBack}>
        {backLabel}
      </button>
      {run === undefined && <p>{unavailableText}</p>}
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
            onAnswer={(id) => setRun(source.answer(id))}
          />
          {run.cameraAnswer && signingIndex !== run.index && (
            <button type="button" onClick={() => setSigningIndex(run.index)}>
              Or sign it to the camera
            </button>
          )}
        </>
      )}
      {run && !run.finished && (
        <LessonCamera practice={practice} cameraVideo={cameraVideo} target={cameraTarget} reference={null} onMatched={matched} />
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
                    {onReview ? (
                      <button type="button" onClick={() => onReview(sign.id)}>
                        Review {sign.englishMeaning}
                      </button>
                    ) : (
                      sign.englishMeaning
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <button type="button" onClick={() => setRun(source.start())}>
            {retryLabel}
          </button>
        </>
      )}
      {run && (
        <div className="step-actions">
          <p role="status">{run.result ? `${run.result.correct} of ${run.result.total} correct — ${resultLabel}` : feedback(run)}</p>
          {run.answer && !run.finished && (
            <button type="button" ref={continueButton} onClick={() => setRun(source.next())}>
              Continue
            </button>
          )}
        </div>
      )}
    </section>
  );
}
