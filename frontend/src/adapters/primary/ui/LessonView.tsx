import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FslSignItem, LessonModule } from '../../../domain/content/catalog.types';
import type { LessonQuizPort, LessonRun } from '../../../ports/inbound/lessonQuizPort';
import { SignCard } from './SignReference';

export interface LessonViewProps {
  lessons: LessonQuizPort;
  module: LessonModule;
  lessonNumber: number;
  onBack: () => void;
}

const LABEL = 'prototype references, pending FSL educator review';
const lessonDone = ({ lessonNumber, score }: LessonRun) =>
  score.total > 0
    ? `Lesson ${lessonNumber} complete — ${score.correct} of ${score.total} correct (${LABEL})`
    : `Lesson ${lessonNumber} complete — ${LABEL}`;
const englishOf = (run: LessonRun, id: string) => run.options.find((o) => o.id === id)?.englishMeaning;
const feedback = (run: LessonRun) => {
  const { answer, sign, match } = run;
  if (match) {
    const { mistakes, lastTry } = match;
    if (answer) return mistakes === 0 ? 'Correct — all pairs matched' : `All pairs matched — ${mistakes} wrong ${mistakes === 1 ? 'try' : 'tries'}`;
    if (!lastTry) return '';
    return lastTry.correct ? `Matched: ${englishOf(run, lastTry.leftId)}` : 'Not a pair — try again';
  }
  return answer ? (answer.correct ? 'Correct' : `Incorrect — the answer is ${sign?.englishMeaning}`) : '';
};

const pictureOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION');

/** One short lesson: each new sign in turn, then mixed exercises, then a scored summary. */
export default function LessonView({ lessons, module, lessonNumber, onBack }: LessonViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const [run, setRun] = useState<LessonRun | undefined>(() => lessons.startLesson(module.slug, lessonNumber));

  useEffect(() => heading.current?.focus(), []);
  // Controls come and go between steps: keep keyboard focus on what the learner needs next.
  const exerciseStep = run?.step && run.step.kind !== 'INTRO' ? run.stepIndex : -1;
  useEffect(() => {
    if (exerciseStep >= 0) prompt.current?.focus();
  }, [exerciseStep]);
  useEffect(() => {
    if (run?.answer) continueButton.current?.focus();
  }, [run?.answer]);
  useEffect(() => {
    if (run?.finished) backButton.current?.focus();
  }, [run?.finished]);

  const title = `Lesson ${lessonNumber} — ${module.titleEnglish}`;
  const step = run?.step;
  return (
    <section aria-labelledby="lesson-heading">
      <h2 id="lesson-heading" ref={heading} tabIndex={-1}>
        {run ? title : 'Lesson unavailable'}
      </h2>
      <button type="button" ref={backButton} onClick={onBack}>
        Back to lessons
      </button>
      {!run && <p>This lesson is locked or does not exist. Finish the lesson before it first.</p>}
      {run && step && (
        <>
          <progress aria-label="Lesson progress" value={run.stepIndex + 1} max={run.stepCount} />
          <p>
            Step {run.stepIndex + 1} of {run.stepCount}
          </p>
          {step.kind === 'MATCH_PAIRS' ? (
            <MatchPairs
              run={run}
              withPictures={step.withPictures}
              rightIds={step.rightIds}
              promptRef={prompt}
              onTry={(left, right) => setRun(lessons.matchPair(left, right))}
            />
          ) : !run.sign ? null : step.kind === 'INTRO' ? (
            <SignCard sign={run.sign} />
          ) : (
            <Exercise run={run} sign={run.sign} promptRef={prompt} onAnswer={(id) => setRun(lessons.answerStep(id))} />
          )}
        </>
      )}
      {run && (
        // Duolingo-style bottom bar: the one announced message (feedback or the summary) beside Continue.
        <div className="step-actions">
          <p role="status">{run.finished ? lessonDone(run) : feedback(run)}</p>
          {step && (step.kind === 'INTRO' || run.answer) && (
            <button type="button" ref={continueButton} onClick={() => setRun(lessons.continueLesson())}>
              Continue
            </button>
          )}
        </div>
      )}
    </section>
  );
}

interface ExerciseProps {
  run: LessonRun;
  sign: FslSignItem;
  promptRef: RefObject<HTMLHeadingElement | null>;
  onAnswer: (choiceId: string) => void;
}

/** A multiple-choice exercise. Captions and figure captions are left out here: they would name the answer. */
function Exercise({ run, sign, promptRef, onAnswer }: ExerciseProps) {
  const pickSign = run.step?.kind === 'PICK_SIGN';
  const shown = sign.referenceMedia[0];
  const mark = (option: FslSignItem) =>
    !run.answer ? '' : option.id === sign.id ? ' (correct answer)' : option.id === run.answer.choiceId ? ' (your answer)' : '';
  return (
    <div role="group" aria-labelledby="exercise-prompt">
      <h3 id="exercise-prompt" ref={promptRef} tabIndex={-1}>
        {pickSign ? `Which picture shows “${sign.englishMeaning}”?` : 'What does this sign mean?'}
      </h3>
      {!pickSign && shown && (
        <div className="exercise-media">
          {shown.type === 'VIDEO' ? (
            // The reference videos have no audio; their captions name the sign, so they stay on the intro card.
            <video controls muted preload="metadata" width={320} src={shown.src} />
          ) : (
            <img src={shown.src} alt={shown.description} width={160} />
          )}
        </div>
      )}
      <div className="choices">
        {run.options.map((option) => {
          const picture = pictureOf(option);
          return (
            <button key={option.id} type="button" disabled={run.answer !== null} onClick={() => onAnswer(option.id)}>
              {pickSign && picture ? <img src={picture.src} alt={picture.description} width={120} /> : option.englishMeaning}
              {mark(option)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface MatchPairsProps {
  run: LessonRun;
  withPictures: boolean;
  rightIds: readonly string[];
  promptRef: RefObject<HTMLHeadingElement | null>;
  onTry: (leftId: string, rightId: string) => void;
}

/** Matching pairs: choose a sign (picture or Filipino word) on the left, then its English meaning on the right. */
function MatchPairs({ run, withPictures, rightIds, promptRef, onTry }: MatchPairsProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const leftGroup = useRef<HTMLDivElement>(null);
  const matched = new Set(run.match?.matchedIds);
  const lastTry = run.match?.lastTry;
  // After each try, the next pair starts from the first sign still unmatched (Continue takes over at the end).
  useEffect(() => {
    if (lastTry) leftGroup.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [lastTry]);

  const byId = new Map(run.options.map((o) => [o.id, o]));
  const done = (id: string) => (matched.has(id) ? ' (matched)' : '');
  return (
    <div role="group" aria-labelledby="exercise-prompt">
      <h3 id="exercise-prompt" ref={promptRef} tabIndex={-1}>
        {withPictures ? 'Match each sign to its meaning' : 'Match each Filipino word to its English meaning'}
      </h3>
      <div className="match-columns">
        <div role="group" aria-label={withPictures ? 'Signs' : 'Filipino words'} ref={leftGroup}>
          {run.options.map((option) => {
            const picture = pictureOf(option);
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={chosen === option.id}
                disabled={matched.has(option.id)}
                onClick={() => setChosen(chosen === option.id ? null : option.id)}
              >
                {withPictures && picture ? (
                  <img src={picture.src} alt={picture.description} width={96} />
                ) : (
                  <span lang="fil">{option.filipinoMeaning}</span>
                )}
                {done(option.id)}
              </button>
            );
          })}
        </div>
        <div role="group" aria-label="English meanings">
          {rightIds.map((id) => (
            <button
              key={id}
              type="button"
              disabled={matched.has(id)}
              onClick={() => {
                if (!chosen) return;
                setChosen(null);
                onTry(chosen, id);
              }}
            >
              {byId.get(id)?.englishMeaning}
              {done(id)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
