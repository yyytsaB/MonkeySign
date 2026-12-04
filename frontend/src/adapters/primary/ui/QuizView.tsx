import { CalendarCheck, Check, X } from 'lucide-react';
import { ActivityTopBar } from './ActivityTopBar';
import { Mascot } from './Mascot';
import { StatusText } from './StatusText';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { ReviewRun } from '../../../ports/inbound/dailyReviewPort';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { CameraChoicePanel, useCameraChoice } from './CameraChoice';
import { ChoiceExercise, pictureOf } from './ChoiceExercise';
import { LessonCamera, type CameraTarget } from './LessonCamera';

/** Where the questions come from: a module quiz or the Daily Review (memoized by the caller: a new one restarts). */
export interface QuizSource {
  start(): ReviewRun | undefined;
  /** `byCamera`: a camera match (saved as camera evidence). */
  answer(choiceId: string, byCamera?: boolean): ReviewRun;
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
  /** An optional tail for the result line ("3 of 3 correct — …"); none since every sign was reviewed (Dec 4, 2026). */
  resultLabel?: string;
  /** Camera checks for scenario answers the camera can score (the lessons' practice session). */
  practice: PracticeSessionPort;
  cameraVideo: RefObject<HTMLVideoElement | null>;
  tone: MascotTone;
  onBack: () => void;
  /** Leaves for this sign's card on the module page (module quiz only; elsewhere missed signs are listed). */
  onReview?: (signId: string) => void;
  /** The Daily Review offers the camera once at the start ("without" is remembered for this visit). */
  camera?: { off: boolean; onOffChange: (off: boolean) => void };
  /** Mon's line after an answer (the lessons' mascot lines, in the chosen tone). */
  say?: (correct: boolean) => string;
  /** The Daily Review: Mon's line at the start, behind the camera question (Neon pass 4). */
  greeting?: string;
}

const noop = () => {};

const feedback = ({ answer, sign }: ReviewRun) =>
  answer ? (answer.correct ? 'Correct' : `Not quite — the answer is ${sign?.englishMeaning}`) : '';

/** A quiz: one card-pick question per sign (or the camera, where it can score), then the score and signs to review. */
export default function QuizView(props: QuizViewProps) {
  const { source, title, unavailableText, backLabel, retryLabel, resultLabel, practice, cameraVideo, tone, onBack, onReview, camera, say, greeting } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  // null until started; undefined while the quiz is locked. Started in an effect (StrictMode runs initializers twice).
  const [run, setRun] = useState<ReviewRun | undefined | null>(null);
  useEffect(() => setRun(source.start()), [source]);
  // A scenario the learner chose to sign to the camera (by question index), instead of picking a card.
  const [signingIndex, setSigningIndex] = useState<number | null>(null);
  // A "sign it" question the learner chose to answer by card pick instead (by question index).
  const [cardPickAt, setCardPickAt] = useState<number | null>(null);
  const cameraOff = camera?.off ?? false;
  const choice = useCameraChoice(practice, run?.cameraSign ?? undefined, camera?.onOffChange ?? noop, () => heading.current?.focus());
  // The review asks before its first question (which may already be "sign it"); "without" skips the question.
  const choosing = Boolean(camera && run && !run.finished && run.cameraSign && !cameraOff && !choice.on && choice.asking);
  const signItByCamera = run?.question?.kind === 'SIGN_IT' && !run.answer && cardPickAt !== run.index && !cameraOff;
  const cameraTarget: CameraTarget | null =
    run?.sign && (signItByCamera || (run.cameraAnswer && signingIndex === run.index)) ? { sign: run.sign, purpose: 'SIGN_IT', attempt: run.index } : null;
  const askedId = run?.sign?.id;
  // Signing the asked sign (a scenario's answer, or "sign it") is the correct answer. Stable while the question lasts.
  const matched = useCallback(() => {
    if (askedId) setRun(source.answer(askedId, true));
  }, [source, askedId]);
  // Answered "without", or put off: a small pill keeps the way back to the camera.
  const showChoice = choosing || Boolean(camera && run && !run.finished && run.cameraSign && (cameraOff || !choice.on));
  const restart = () => {
    setSigningIndex(null);
    setCardPickAt(null);
    setRun(source.start());
  };

  // Focus: the question on each new one (Retry starts again at 0), Continue once answered, the result at the end.
  const questionKey = run?.question ? `${run.index}:${run.question.kind}:${'signId' in run.question ? run.question.signId : ''}` : null;
  useEffect(() => {
    if (questionKey) prompt.current?.focus();
    else if (run === undefined) heading.current?.focus();
    // cardPickAt and choosing only re-trigger it: the card pick, or the end of the camera question, shows a new prompt.
  }, [questionKey, run, cardPickAt, choosing]);
  useEffect(() => {
    if (run?.answer) continueButton.current?.focus();
  }, [run?.answer]);
  useEffect(() => {
    if (run?.finished) resultHeading.current?.focus();
  }, [run?.finished]);
  const quizMonPose = run?.result ? 'cheer' : run?.answer ? (run.answer.correct ? 'thumbs-up' : 'worried') : 'sign';
  const quizMonMotion = cameraTarget ? '' : quizMonPose === 'cheer' || quizMonPose === 'thumbs-up' ? ' is-pop' : quizMonPose === 'worried' ? ' is-shiver' : '';

  return (
    <section aria-labelledby="quiz-heading" className="lesson-screen">
      <ActivityTopBar
        headingId="quiz-heading"
        headingRef={heading}
        quietTitle={!choosing && Boolean(run?.question)}
        title={run === undefined ? `${title} unavailable` : title}
        leaveLabel={backLabel}
        onLeave={onBack}
        progress={!choosing && run?.question ? <progress aria-label="Quiz progress" value={run.index + 1} max={run.count} /> : undefined}
        count={!choosing && run?.question ? `Question ${run.index + 1} of ${run.count}` : undefined}
      >
      {run === undefined && <p>{unavailableText}</p>}
      {showChoice && (
        <CameraChoicePanel
          activity="review"
          off={cameraOff}
          asking={choice.asking}
          starting={choice.starting}
          note={choice.note}
          onStart={choice.start}
          onContinueWithout={choice.continueWithout}
          onDecideLater={choice.decideLater}
          onShow={choice.prepare}
          hands={practice}
        />
      )}
      </ActivityTopBar>
      {/* Behind the camera question (Neon pass 4): what this review is, before its first question. */}
      {choosing && greeting && run && (
        <div className="review-intro">
          <p className="review-kicker">
            <CalendarCheck aria-hidden="true" size={15} /> {title}
          </p>
          <p className="review-bubble">
            <span className="visually-hidden">Mascot: </span>
            {greeting}
          </p>
          <Mascot pose="sign" size={136} />
          <p className="review-count">
            {run.count} sign{run.count === 1 ? '' : 's'} due today
          </p>
          <p className="review-lead">Keep learned signs fresh with a quick check.</p>
          <ol className="review-steps" aria-hidden="true">
            {Array.from({ length: run.count }, (_, i) => (
              <li key={i}>{i + 1}</li>
            ))}
          </ol>
        </div>
      )}
      {!choosing && run?.question && run.sign && (
        <div className="lesson-stage">
          {/* The design (Nov 29): the quiz's name as a small kicker over the question (the bar's title is hidden). */}
          <p className="quiz-kicker" aria-hidden="true">
            {title.replace(' — ', ' · ')}
          </p>
          {signItByCamera ? (
            <div role="group" aria-labelledby="exercise-prompt">
              <h3 id="exercise-prompt" ref={prompt} tabIndex={-1}>
                Sign “{run.sign.englishMeaning}”
              </h3>
              <p>Sign it to the camera from memory.</p>
              <button type="button" onClick={() => setCardPickAt(run.index)}>
                No camera? Pick instead
              </button>
            </div>
          ) : (
          <ChoiceExercise
            // A "sign it" card pick shows pictures; a sign without one (a greeting) is asked by its meaning instead.
            step={run.question.kind === 'SIGN_IT' && !pictureOf(run.sign) ? { ...run.question, kind: 'PICK_MEANING' } : run.question}
            sign={run.sign}
            options={run.options}
            answer={run.answer}
            situation={run.situation}
            tone={tone}
            promptRef={prompt}
            onAnswer={(id) => setRun(source.answer(id))}
          />
          )}
          {run.cameraAnswer && signingIndex !== run.index && (
            <button type="button" onClick={() => setSigningIndex(run.index)}>
              Or sign it to the camera
            </button>
          )}
        </div>
      )}
      {run && !run.finished && (
        <LessonCamera
          practice={practice}
          cameraVideo={cameraVideo}
          target={choosing ? null : cameraTarget}
          reference={null}
          onMatched={matched}
          alreadyOpen={choice.started}
          onRunningChange={choice.onRunningChange}
        />
      )}
      {run?.result && (
        // The result in the middle of the screen, like a finished lesson's (user review after the HCI demo, Dec 4: on
        // phones it sat at the top with the screen empty under it): Mon once, the heading, the score, the signs to
        // review, then the retry, all centred. The bar below still announces the result in words.
        <div className="lesson-done quiz-done">
          <Mascot pose="cheer" size={150} motion="celebrate" />
          <h3 ref={resultHeading} tabIndex={-1} className="lesson-done-title">
            Quiz result
          </h3>
          <p className="lesson-done-score" aria-hidden="true">
            {run.result.correct} of {run.result.total} correct
          </p>
          {run.result.missed.length > 0 && (
            <>
              <p>Signs to review:</p>
              <ul className="quiz-review-list">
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
          <button type="button" onClick={restart}>
            {retryLabel}
          </button>
        </div>
      )}
      {run && (
        // The lessons' bottom bar (the design): green after a right answer, red after a wrong one, Mon on the left; the
        // icon and the words say it too (never colour alone).
        <div className={`step-actions${run.answer && !run.finished ? (run.answer.correct ? ' is-correct' : ' is-wrong') : run.result ? ' is-summary' : ''}`}>
          <div className="step-mon">
            {/* A spring pop for a right answer or the result, a shiver for a wrong one; still while the camera checks. */}
            <span key={`${quizMonPose}-${run.index}`} className={`step-mon-art${quizMonMotion}`}>
              <Mascot pose={quizMonPose} size={120} />
            </span>
            <p className="mascot-line mon-bubble" aria-live="polite">
              {run.answer && !run.finished && say ? (
                <span key={`${run.index}-${run.answer.correct}`} className="bubble-pop">
                  <span className="visually-hidden">Mascot: </span>
                  {say(run.answer.correct)}
                </span>
              ) : (
                ''
              )}
            </p>
          </div>
          {run.answer && !run.finished && (
            <span className="feedback-icon" aria-hidden="true">
              {run.answer.correct ? <Check size={22} strokeWidth={3} /> : <X size={22} strokeWidth={3} />}
            </span>
          )}
          <p role="status">
            <StatusText text={run.result ? `${run.result.correct} of ${run.result.total} correct${resultLabel ? ` — ${resultLabel}` : ''}` : feedback(run)} />
          </p>
          {run.answer && !run.finished && (
            <button type="button" className="primary success" ref={continueButton} onClick={() => setRun(source.next())}>
              Continue
            </button>
          )}
        </div>
      )}
    </section>
  );
}
