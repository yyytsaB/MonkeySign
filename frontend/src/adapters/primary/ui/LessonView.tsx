import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import { isCameraScorable, type LessonStep } from '../../../domain/lesson/lessonSteps';
import type { MascotEvent, MascotTone } from '../../../domain/lesson/mascotLines';
import type { LessonQuizPort, LessonRun } from '../../../ports/inbound/lessonQuizPort';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { ChoiceExercise, pictureOf } from './ChoiceExercise';
import { LessonCamera, type CameraTarget } from './LessonCamera';
import { PrivacyNotice } from './PrivacyNotice';
import { SignCard } from './SignReference';

export interface LessonViewProps {
  lessons: LessonQuizPort;
  /** Every camera or self-check attempt in a lesson goes through the practice session. */
  practice: PracticeSessionPort;
  /** Live camera element handed to the camera adapter by the composition root. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
  module: LessonModule;
  lessonNumber: number;
  /** The mascot's tone and the scenarios' wording: Pinoy, or Classroom Mode. */
  tone: MascotTone;
  /** The learner chose to learn without the camera (remembered for this visit only, never stored). */
  cameraOff: boolean;
  onCameraOffChange: (off: boolean) => void;
  onBack: () => void;
}

const CAMERA_FAILED = 'The camera could not start. Allow camera access for this site, or carry on without it.';

const LABEL = 'prototype references, pending FSL educator review';
const lessonDone = ({ lessonNumber, score, bonus }: LessonRun) => {
  const name = bonus ? 'Bonus round' : `Lesson ${lessonNumber}`;
  if (score.total === 0) return `${name} complete — ${LABEL}`;
  const notes = [
    score.cameraMatches > 0 ? `; ${score.cameraMatches} signed to the camera` : '',
    score.cardPicks > 0 ? `; ${score.cardPicks} by card pick instead of the camera` : '',
    score.shownReferences > 0 ? `; Show me used on ${score.shownReferences} sign${score.shownReferences === 1 ? '' : 's'}` : '',
    score.retried > 0 ? `; ${score.retried} mistake${score.retried === 1 ? '' : 's'} fixed by retrying` : '',
  ].join('');
  return `${name} complete — ${score.correct} of ${score.total} correct${notes} (${LABEL})`;
};
const englishOf = (run: LessonRun, id: string) => run.options.find((o) => o.id === id)?.englishMeaning;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const feedback = (run: LessonRun) => {
  const { answer, sign, match, spell, step } = run;
  if (spell && step?.kind === 'SPELL_WORD') {
    if (answer) return spell.mistakes === 0 ? `Correct — ${step.word} spelled` : `${step.word} spelled — ${plural(spell.mistakes, 'wrong tile')}`;
    if (!spell.lastTry) return '';
    return spell.lastTry.correct ? `Spelled: ${step.word.slice(0, spell.spelledCount)}` : 'Not the next letter — try again';
  }
  if (match) {
    const { mistakes, lastTry } = match;
    if (answer) return mistakes === 0 ? 'Correct — all pairs matched' : `All pairs matched — ${mistakes} wrong ${mistakes === 1 ? 'try' : 'tries'}`;
    if (!lastTry) return '';
    return lastTry.correct ? `Matched: ${englishOf(run, lastTry.leftId)}` : 'Not a pair — try again';
  }
  if (answer && run.signIt && !run.signIt.cardPick) return 'Correct — camera match (prototype target)';
  return answer ? (answer.correct ? 'Correct' : `Incorrect — the answer is ${sign?.englishMeaning}`) : '';
};


/** What the mascot reacts to in the bottom bar: the finished lesson, or the current step's answer. */
const answerEvent = (run: LessonRun): MascotEvent | null =>
  run.finished ? { kind: 'COMPLETED' } : run.answer ? { kind: run.answer.correct ? 'CORRECT' : 'WRONG' } : null;

/**
 * One short lesson: each new sign in turn (with an optional, unscored Try it), mixed exercises, "sign it" from
 * memory by camera (or a picture card pick without one), then a scored summary.
 */
export default function LessonView(props: LessonViewProps) {
  const { lessons, practice, cameraVideo, module, lessonNumber, tone, cameraOff, onCameraOffChange, onBack } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  // null until started; undefined for a locked or unknown lesson. Started in an effect, not a state initializer:
  // StrictMode runs initializers twice, and the screen must show the lesson the service actually holds.
  const [run, setRun] = useState<LessonRun | undefined | null>(null);
  useEffect(() => setRun(lessons.startLesson(module.slug, lessonNumber)), [lessons, module.slug, lessonNumber]);
  const [tryingIndex, setTryingIndex] = useState<number | null>(null);
  /** The scenario step the learner chose to sign to the camera instead of picking a card. */
  const [signingIndex, setSigningIndex] = useState<number | null>(null);
  // Once chosen, the camera spells every remaining word of the bonus round (tiles stay available).
  const [spellByCamera, setSpellByCamera] = useState(false);
  // The camera choice offered at the start (user request, Nov 23): one sign to open the camera with, whether it was
  // started for this lesson, whether it is running now, and a note when it could not start.
  const warmSign = module.signs.find(isCameraScorable);
  const [cameraStarted, setCameraStarted] = useState(false);
  const [cameraRunning, setCameraRunning] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraNote, setCameraNote] = useState('');
  /** Explicit click only: opens the camera for the lesson; if it cannot start, the lesson carries on without it. */
  const startCamera = async () => {
    if (!warmSign) return;
    setStartingCamera(true);
    setCameraNote('');
    practice.open(warmSign.id);
    const next = await practice.enableCamera();
    setStartingCamera(false);
    const ok = next.camera === 'RUNNING';
    setCameraStarted(ok);
    setCameraNote(ok ? '' : CAMERA_FAILED);
    onCameraOffChange(!ok);
    heading.current?.focus();
  };
  // Once running (from the start panel or a step's Enable camera), the lesson counts the camera as on.
  const cameraRunningChanged = useCallback((running: boolean) => {
    setCameraRunning(running);
    if (running) setCameraStarted(true);
  }, []);
  const continueWithoutCamera = () => {
    onCameraOffChange(true);
    heading.current?.focus();
  };

  useEffect(() => heading.current?.focus(), []);
  // Controls come and go between steps: keep keyboard focus on what the learner needs next.
  const exerciseStep = run?.step && run.step.kind !== 'INTRO' ? run.stepIndex : -1;
  // Show me and the card pick also remove the button just used.
  const cardPick = run?.signIt?.cardPick;
  const shownReference = run?.signIt?.shownReference;
  useEffect(() => {
    if (exerciseStep >= 0) prompt.current?.focus();
  }, [exerciseStep, cardPick, shownReference]);
  useEffect(() => {
    if (run?.answer) continueButton.current?.focus();
  }, [run?.answer]);
  useEffect(() => {
    if (run?.finished) backButton.current?.focus();
  }, [run?.finished]);
  // Back keeps focus on itself (press again to go further), or on Continue once the first step is reached.
  const stepBackButton = useRef<HTMLButtonElement>(null);
  const wentBack = useRef(false);
  useEffect(() => {
    if (!wentBack.current) return;
    wentBack.current = false;
    (stepBackButton.current ?? continueButton.current)?.focus();
  });
  const goBack = () => {
    wentBack.current = true;
    setRun(lessons.backLesson());
  };

  const title = `${run?.bonus ? 'Bonus round' : `Lesson ${lessonNumber}`} — ${module.titleEnglish}`;
  const step = run?.step;
  // Without the camera, "sign it" is a picture pick from the start (the camera can be turned on again).
  const pendingSignIt = step?.kind === 'SIGN_IT' && !run?.signIt?.cardPick && !run?.answer;
  useEffect(() => {
    if (cameraOff && pendingSignIt) setRun(lessons.useCardPick());
  }, [cameraOff, pendingSignIt, lessons]);
  // The camera checks the intro sign after Try it, and a "sign it" sign until it is answered or becomes a card pick.
  // A spelling step checks its next letter (run.sign) by camera once the learner chose to.
  const signItLive =
    (step?.kind === 'SIGN_IT' && !run?.signIt?.cardPick && !run?.answer) ||
    (step?.kind === 'SPELL_WORD' && spellByCamera) ||
    (step?.kind === 'SITUATION' && !!run?.cameraAnswer && signingIndex === run.stepIndex);
  const cameraTarget: CameraTarget | null =
    run?.sign && signItLive
      ? { sign: run.sign, purpose: 'SIGN_IT' }
      : run?.sign && step?.kind === 'INTRO' && tryingIndex === run.stepIndex
        ? { sign: run.sign, purpose: 'TRY' }
        : null;
  // Stable while the step lasts, so the camera loop is not restarted on every render.
  const matched = useCallback(() => setRun(lessons.recordCameraMatch()), [lessons]);
  const say = useCallback((event: MascotEvent) => lessons.mascotLine(event, tone), [lessons, tone]);
  const reaction = run ? answerEvent(run) : null;
  const picture = run?.sign?.referenceMedia.find((m) => m.type === 'ILLUSTRATION');
  const cameraOn = cameraStarted || cameraRunning;
  // Asked until answered (hidden while a camera check shows its own notice); "off" stays as a way back.
  const showChoice = Boolean(warmSign && run && !run.finished && !cameraOn && (cameraOff || !cameraTarget));
  return (
    <section aria-labelledby="lesson-heading">
      <h2 id="lesson-heading" ref={heading} tabIndex={-1}>
        {run === undefined ? 'Lesson unavailable' : run ? title : ''}
      </h2>
      <button type="button" ref={backButton} onClick={onBack}>
        Back to lessons
      </button>
      {run?.bonus && <p>Fingerspell modern Filipino slang that usually has no sign of its own (draft word list, for the team to edit).</p>}
      {run === undefined && <p>This lesson is locked or does not exist. Finish the lesson before it first.</p>}
      {showChoice && (
        <section aria-label="Camera for this lesson" className="panel">
          {cameraOff ? (
            <>
              {cameraNote && <p>{cameraNote}</p>}
              <p>
                Camera off for this visit. Signing steps are picture picks.{' '}
                <button type="button" onClick={startCamera} disabled={startingCamera}>
                  {startingCamera ? 'Starting camera…' : 'Turn the camera on'}
                </button>
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>Use the camera in this lesson?</strong> It checks your signing as you go. Without it, signing
                steps become picture picks; you can turn it on later.
              </p>
              <PrivacyNotice />
              <button type="button" onClick={startCamera} disabled={startingCamera}>
                {startingCamera ? 'Starting camera…' : 'Use the camera'}
              </button>{' '}
              <button type="button" onClick={continueWithoutCamera}>
                Continue without the camera
              </button>
            </>
          )}
        </section>
      )}
      {run && step && (
        <>
          <progress aria-label="Lesson progress" value={run.stepIndex + 1} max={run.stepCount} />
          <p>
            Step {run.stepIndex + 1} of {run.stepCount}
          </p>
          {run.isRetry && (
            <p>
              <strong>Retry a mistake</strong>
            </p>
          )}
          {step.kind === 'MATCH_PAIRS' ? (
            <MatchPairs
              run={run}
              withPictures={step.withPictures}
              rightIds={step.rightIds}
              promptRef={prompt}
              onTry={(left, right) => setRun(lessons.matchPair(left, right))}
            />
          ) : step.kind === 'SPELL_WORD' ? (
            <SpellWord
              run={run}
              step={step}
              promptRef={prompt}
              byCamera={spellByCamera}
              cameraOff={cameraOff}
              onPick={(id) => setRun(lessons.spellLetter(id))}
              onUseCamera={() => setSpellByCamera(true)}
            />
          ) : !run.sign ? null : step.kind === 'INTRO' ? (
            <>
              <SignCard sign={run.sign} />
              {tryingIndex !== run.stepIndex && !cameraOff && (
                <button type="button" onClick={() => setTryingIndex(run.stepIndex)}>
                  Try it
                </button>
              )}
            </>
          ) : step.kind === 'SIGN_IT' && !run.signIt?.cardPick ? (
            <div role="group" aria-labelledby="exercise-prompt">
              <h3 id="exercise-prompt" ref={prompt} tabIndex={-1}>
                Sign “{run.sign.englishMeaning}”
              </h3>
              {!run.signIt?.shownReference && !run.answer && (
                <button type="button" onClick={() => setRun(lessons.showReference())}>
                  Show me
                </button>
              )}{' '}
              {!run.answer && (
                <button type="button" onClick={() => setRun(lessons.useCardPick())}>
                  No camera? Pick the picture instead
                </button>
              )}
            </div>
          ) : (
            <>
              <ChoiceExercise
                step={run.step}
                sign={run.sign}
                options={run.options}
                answer={run.answer}
                situation={run.situation}
                tone={tone}
                promptRef={prompt}
                onAnswer={(id) => setRun(lessons.answerStep(id))}
              />
              {run.cameraAnswer && signingIndex !== run.stepIndex && !cameraOff && (
                <button type="button" onClick={() => setSigningIndex(run.stepIndex)}>
                  Or sign it to the camera
                </button>
              )}
            </>
          )}
        </>
      )}
      {run && !run.finished && (
        <LessonCamera
          practice={practice}
          cameraVideo={cameraVideo}
          target={cameraTarget}
          reference={
            picture && run.sign && (cameraTarget?.purpose === 'TRY' || run.signIt?.shownReference)
              ? { src: picture.src, alt: `Reference photo for ${run.sign.englishMeaning}` }
              : null
          }
          onMatched={matched}
          mascotLine={say}
          alreadyOpen={cameraStarted}
          onRunningChange={cameraRunningChanged}
        />
      )}
      {run && (
        // Duolingo-style bottom bar: the one announced message (feedback or the summary) beside Continue.
        <div className="step-actions">
          <p role="status">{run.finished ? lessonDone(run) : feedback(run)}</p>
          {/* Alongside, never instead of, the written feedback; always mounted so changes are announced. */}
          <p className="mascot-line" aria-live="polite">
            {reaction ? `Mascot: ${say(reaction)}` : ''}
          </p>
          {run.canGoBack && (
            <>
              <button type="button" ref={stepBackButton} onClick={goBack}>
                Back
              </button>{' '}
            </>
          )}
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

interface SpellWordProps {
  run: LessonRun;
  step: Extract<LessonStep, { kind: 'SPELL_WORD' }>;
  promptRef: RefObject<HTMLHeadingElement | null>;
  byCamera: boolean;
  /** The learner chose no camera: tiles only. */
  cameraOff: boolean;
  onPick: (letterId: string) => void;
  onUseCamera: () => void;
}

/** Fingerspell a word: pick its letters' picture tiles in order, or sign them one by one to the camera. */
function SpellWord({ run, step, promptRef, byCamera, cameraOff, onPick, onUseCamera }: SpellWordProps) {
  const spelled = step.word.slice(0, run.spell?.spelledCount ?? 0);
  return (
    <div role="group" aria-labelledby="exercise-prompt">
      <h3 id="exercise-prompt" ref={promptRef} tabIndex={-1}>
        Fingerspell “{step.word}”
      </h3>
      <p>
        Spelled so far: {spelled || 'nothing yet'} ({spelled.length} of {step.word.length} letters)
      </p>
      {!run.answer && !byCamera && !cameraOff && (
        <button type="button" onClick={onUseCamera}>
          Spell with the camera
        </button>
      )}
      <div className="choices" role="group" aria-label="Letter tiles">
        {run.options.map((option) => {
          const picture = pictureOf(option);
          return (
            <button key={option.id} type="button" disabled={run.answer !== null} onClick={() => onPick(option.id)}>
              {picture ? <img src={picture.src} alt={picture.description} width={96} /> : option.fslGloss}
            </button>
          );
        })}
      </div>
    </div>
  );
}
