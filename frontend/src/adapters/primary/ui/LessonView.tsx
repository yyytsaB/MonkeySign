import { Camera, Check, Clock, EyeOff, Hand, Heart, X } from 'lucide-react';
import { StatusText } from './StatusText';
import { ActivityTopBar } from './ActivityTopBar';
import { Mascot } from './Mascot';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import { isCameraScorable, type LessonStep } from '../../../domain/lesson/lessonSteps';
import type { MascotEvent, MascotTone } from '../../../domain/lesson/mascotLines';
import type { LessonQuizPort, LessonRun } from '../../../ports/inbound/lessonQuizPort';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { ChoiceExercise, pictureOf } from './ChoiceExercise';
import { LessonCamera, type CameraTarget } from './LessonCamera';
import { CameraChoicePanel, useCameraChoice } from './CameraChoice';
import { SignCard } from './SignReference';
import { balancedColumns, LetterSlots } from './LetterSlots';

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
  /** Shown on the lesson-complete screen to move directly to the next lesson or Boss Fight. */
  nextAction?: { label: string; onStart: () => void };
  /** Beside it, while the lesson is not yet mastered: moving on without its next stage ("Skip to Lesson 2"). */
  skipAction?: { label: string; onStart: () => void };
  onBack: () => void;
  /** The lesson reached its summary (Mon beside the trail then celebrates). */
  onFinished?: () => void;
  /** Offered once, on the summary of the lesson that finishes the alphabet (absent where there is no alphabet). */
  onChooseNickname?: () => void;
}


const LABEL = 'prototype references, pending FSL educator review';
const STAGE_NAME: Record<LessonRun['stage'], string> = { 1: '', 2: ' · Practice', 3: ' · Master' };
/** "Lesson 2", "Lesson 2 · Practice" (spec 010), or "Bonus round". */
const runName = ({ bonus, lessonNumber, stage }: LessonRun) => (bonus ? 'Bonus round' : `Lesson ${lessonNumber}${STAGE_NAME[stage]}`);
/** Master's clock is read this often (spec 010). */
const TICK_MS = 250;
const DONE_TITLE: Record<LessonRun['stage'], string> = { 1: 'Lesson complete!', 2: 'Practice complete!', 3: 'Lesson mastered!' };
const lessonDone = (run: LessonRun) => {
  const { score, hearts } = run;
  const name = runName(run);
  if (run.outOfHearts) return `Out of hearts — ${name} ended with ${score.correct} right. Nothing is lost: try again any time (${LABEL})`;
  if (score.total === 0) return `${name} complete — ${LABEL}`;
  const notes = [
    hearts ? `; ${hearts.left} of ${hearts.max} hearts left` : '',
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
  if (run.timedOut) return `Time's up — the answer is ${sign?.englishMeaning}`;
  if (answer && run.signIt && !run.signIt.cardPick) return 'Correct — camera match (prototype target)';
  return answer ? (answer.correct ? 'Correct' : `Not quite — the answer is ${sign?.englishMeaning}`) : '';
};


/** What the mascot reacts to in the bottom bar: the finished lesson (or Master out of hearts), or the current step's answer. */
const answerEvent = (run: LessonRun): MascotEvent | null =>
  run.outOfHearts ? { kind: 'WRONG' } : run.finished ? { kind: 'COMPLETED' } : run.answer ? { kind: run.answer.correct ? 'CORRECT' : 'WRONG' } : null;

/**
 * One short lesson: each new sign in turn (with an optional, unscored Try it), mixed exercises, "sign it" from
 * memory by camera (or a picture card pick without one), then a scored summary.
 */
export default function LessonView(props: LessonViewProps) {
  const { lessons, practice, cameraVideo, module, lessonNumber, tone, cameraOff, onCameraOffChange, onBack, onFinished, onChooseNickname, nextAction, skipAction } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  // null until started; undefined for a locked or unknown lesson. Started in an effect, not a state initializer:
  // StrictMode runs initializers twice, and the screen must show the lesson the service actually holds.
  const [run, setRun] = useState<LessonRun | undefined | null>(null);
  // Master (spec 010) opens on its rules and the Relaxed timing choice; Learn and Practice start at once.
  const [masterNext] = useState(() => lessons.listLessons(module.slug).some((l) => l.number === lessonNumber && !l.bonus && l.stage >= 2));
  const [relaxed, setRelaxed] = useState(false);
  useEffect(() => {
    if (!masterNext) setRun(lessons.startLesson(module.slug, lessonNumber));
  }, [masterNext, lessons, module.slug, lessonNumber]);
  const [tryingIndex, setTryingIndex] = useState<number | null>(null);
  /** The scenario step the learner chose to sign to the camera instead of picking a card. */
  const [signingIndex, setSigningIndex] = useState<number | null>(null);
  /** Start Master, or Try again after running out of hearts. */
  const startMaster = () => {
    setTryingIndex(null);
    setSigningIndex(null);
    setRun(lessons.startLesson(module.slug, lessonNumber, { relaxed }));
  };
  const alphabet = module.signs.some((s) => s.category === 'ALPHABET');
  // Once chosen, the camera spells every remaining word of the bonus round (tiles stay available).
  const [spellByCamera, setSpellByCamera] = useState(false);
  // The camera choice offered at the start (user request, Nov 23), opened on the module's first camera sign.
  const warmSign = module.signs.find(isCameraScorable);
  // After the offer: the first exercise's prompt when the lesson starts with one (the bonus round), else the heading.
  const camera = useCameraChoice(practice, warmSign, onCameraOffChange, () => (prompt.current ?? heading.current)?.focus());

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
  // The nickname unlocks when this lesson finishes the alphabet: say so on its summary, once (nothing is stored).
  const [alphabetWasDone] = useState(() => lessons.alphabetLessonsDone());
  const [offerDismissed, setOfferDismissed] = useState(false);
  const offerNickname = Boolean(run?.finished && onChooseNickname && !alphabetWasDone && !offerDismissed && lessons.alphabetLessonsDone());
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

  const title = `${run ? runName(run) : `Lesson ${lessonNumber}${masterNext ? ' · Master' : ''}`} — ${module.titleEnglish}`;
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
      ? { sign: run.sign, purpose: 'SIGN_IT', attempt: `${run.stepIndex}:${run.spell?.spelledCount ?? 0}` }
      : run?.sign && step?.kind === 'INTRO' && tryingIndex === run.stepIndex
        ? { sign: run.sign, purpose: 'TRY', attempt: run.stepIndex }
        : null;
  // Stable while the step lasts, so the camera loop is not restarted on every render.
  const matched = useCallback(() => setRun(lessons.recordCameraMatch()), [lessons]);
  const say = useCallback((event: MascotEvent) => lessons.mascotLine(event, tone), [lessons, tone]);
  const reaction = run ? answerEvent(run) : null;
  // Mon's line from a running camera check (one voice: it shows in his bubble on the bottom bar).
  const [cameraLine, setCameraLine] = useState<string | null>(null);
  const monLine = reaction ? say(reaction) : cameraLine;
  const picture = run?.sign?.referenceMedia.find((m) => m.type === 'ILLUSTRATION');
  const finished = Boolean(run?.finished);
  const outOfHearts = Boolean(run?.outOfHearts);
  useEffect(() => {
    if (finished && !outOfHearts) onFinished?.();
  }, [finished, outOfHearts, onFinished]);
  // Mon on the bottom bar: a spring pop for a right answer or the summary, a shiver for a wrong one; still while the
  // camera checks a sign (nothing moves beside the hand guide). A new key replays it.
  const monPose = run?.finished ? (run.outOfHearts ? 'worried' : 'cheer') : run?.answer ? (run.answer.correct ? 'thumbs-up' : 'worried') : cameraLine ? 'think' : 'sign';
  const monMotion = cameraTarget ? '' : monPose === 'cheer' || monPose === 'thumbs-up' ? ' is-pop' : monPose === 'worried' ? ' is-shiver' : '';
  // Asked until answered (hidden while a camera check shows its own notice); "off" stays as a way back.
  const showChoice = Boolean(warmSign && run && !run.finished && !camera.on && (cameraOff || !cameraTarget));
  // Master's clock (spec 010): read a few times a second while it runs. It waits while the camera offer is open, or a
  // camera step cannot see a ready hand (told again for every step).
  const clockRunning = typeof run?.remainingMs === 'number';
  useEffect(() => {
    if (!clockRunning) return;
    const timer = setInterval(() => setRun(lessons.tickLesson()), TICK_MS);
    return () => clearInterval(timer);
  }, [clockRunning, lessons]);
  const [cameraReady, setCameraReady] = useState(false);
  const holdClock = (showChoice && camera.asking && !cameraOff) || (cameraTarget?.purpose === 'SIGN_IT' && !cameraReady);
  const master = Boolean(run?.hearts && !run.finished);
  const stepIndex = run?.stepIndex;
  useEffect(() => {
    if (master) setRun(lessons.setLessonTimerPaused(holdClock));
  }, [master, holdClock, stepIndex, lessons]);
  const hearts = run?.hearts ?? null;
  // The heart a mistake just emptied cracks (once per answer).
  const lostHeart = hearts && run?.answer && !run.answer.correct ? hearts.left : -1;
  return (
    <section aria-labelledby="lesson-heading" className={`lesson-screen${hearts ? ' is-master' : ''}`}>
      {/* The design's one-line top bar: leave, where you are, how far, and the camera. */}
      <ActivityTopBar
        headingId="lesson-heading"
        headingRef={heading}
        quietTitle={Boolean(run && step)}
        large={masterNext && run === null}
        title={run === undefined ? 'Lesson unavailable' : run || masterNext ? title : ''}
        leaveLabel="Back to lessons"
        onLeave={onBack}
        leaveRef={backButton}
        progress={run && step ? <progress aria-label="Lesson progress" value={run.stepIndex + 1} max={run.stepCount} /> : undefined}
        count={run && step ? `Step ${run.stepIndex + 1} of ${run.stepCount}` : undefined}
      >
        {hearts && step && (
          <span className="hud-chip" aria-hidden="true">
            {Array.from({ length: hearts.max }, (_, i) => (
              <Heart key={`${i}-${run?.stepIndex}`} size={16} className={i < hearts.left ? 'heart is-full' : i === lostHeart ? 'heart is-lost' : 'heart'} />
            ))}
            <span className="hud-count">
              {' '}
              {hearts.left} / {hearts.max}
            </span>
          </span>
        )}
        {typeof run?.remainingMs === 'number' && (
          <span className={`hud-chip is-timer${run.timerPaused ? ' is-paused' : ''}`} aria-hidden="true">
            <Clock size={16} /> {run.timerPaused ? 'Paused' : `${Math.ceil(run.remainingMs / 1000)} s`}
          </span>
        )}
        {showChoice && (
          <CameraChoicePanel
            activity="lesson"
            off={cameraOff}
            asking={camera.asking}
            starting={camera.starting}
            note={camera.note}
            onStart={camera.start}
            onContinueWithout={camera.continueWithout}
            onDecideLater={camera.decideLater}
            onShow={camera.prepare}
            hands={practice}
          />
        )}
      </ActivityTopBar>
      {run?.bonus && <p className="lesson-note">Fingerspell modern Filipino slang that usually has no sign of its own (draft word list, for the team to edit).</p>}
      {run === undefined && <p>This lesson is locked or does not exist. Finish the lesson before it first.</p>}
      {masterNext && run === null && (
        // Master's rules (spec 010), with Relaxed timing as in the games.
        <div className="boss-setup master-setup">
          <div className="boss-intro">
            <Mascot pose="sign" size={96} motion="settle" />
            <p>
              Sign every {alphabet ? 'letter' : 'sign'} of Lesson {lessonNumber} from memory. Master it to turn the lesson gold.
            </p>
          </div>
          <ul className="boss-rules">
            <li>
              <span className="rule-icon is-danger" aria-hidden="true">
                <Heart size={18} />
              </span>
              <span>
                <strong>3 hearts</strong> A mistake or a time-out costs one.
              </span>
            </li>
            <li>
              <span className="rule-icon" aria-hidden="true">
                <EyeOff size={18} />
              </span>
              <span>
                <strong>No hints</strong> No Show me, and the choices look alike.
              </span>
            </li>
            <li>
              <span className="rule-icon" aria-hidden="true">
                <Clock size={18} />
              </span>
              <span>
                <strong>10 s / 15 s</strong> 10 s to pick, 15 s to sign. The clock waits until the camera sees your hand.
              </span>
            </li>
          </ul>
          <label className="option-card switch-card">
            <span className="switch-text">
              <span className="switch-title">Relaxed timing (no timer)</span>
              <span className="option-help">
                <span className="visually-hidden"> — </span>Turn off the countdown so you can sign at your own pace.
              </span>
            </span>
            <input type="checkbox" className="switch" checked={relaxed} onChange={(e) => setRelaxed(e.target.checked)} />
          </label>
          <div className="setup-cta-row">
            <button type="button" className="primary boss-start" onClick={startMaster}>
              Start Master
            </button>
          </div>
        </div>
      )}
      {run && step && (
        <div className="lesson-stage">
          {hearts && (
            <p className="visually-hidden">
              Hearts: {hearts.left} of {hearts.max}
              {typeof run.remainingMs === 'number'
                ? ` · Time left: ${Math.ceil(run.remainingMs / 1000)} s${run.timerPaused ? ' — paused until the camera sees your hand' : ''}`
                : ''}
            </p>
          )}
          {run.isRetry && (
            <p className="retry-pill">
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
              kicker={title.replace(' — ', ' · ')}
              run={run}
              step={step}
              promptRef={prompt}
              byCamera={spellByCamera}
              cameraOff={cameraOff}
              onPick={(id) => setRun(lessons.spellLetter(id))}
              onUseCamera={() => setSpellByCamera(true)}
              onUseTiles={() => setSpellByCamera(false)}
            />
          ) : !run.sign ? null : step.kind === 'INTRO' ? (
            <>
              <SignCard sign={run.sign} variant={cameraTarget?.purpose === 'TRY' && picture ? 'compact' : 'intro'} />
              {tryingIndex !== run.stepIndex && !cameraOff && (
                <button type="button" onClick={() => setTryingIndex(run.stepIndex)}>
                  Try it
                </button>
              )}
            </>
          ) : step.kind === 'SIGN_IT' && !run.signIt?.cardPick && !cameraOff ? (
            <h3 id="exercise-prompt" ref={prompt} tabIndex={-1}>
              Sign “{run.sign.englishMeaning}”
            </h3>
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
                onAnswer={(id) => {
                  // Without the camera, "sign it" is shown as its picture pick from the first frame (no flash of
                  // "Sign …"); make sure the lesson has switched it before answering.
                  if (step.kind === 'SIGN_IT' && !run.signIt?.cardPick) lessons.useCardPick();
                  setRun(lessons.answerStep(id));
                }}
              />
              {run.cameraAnswer && signingIndex !== run.stepIndex && !cameraOff && (
                <button type="button" onClick={() => setSigningIndex(run.stepIndex)}>
                  Or sign it to the camera
                </button>
              )}
            </>
          )}
        </div>
      )}
      {run?.finished && (
        // The finished lesson: Mon cheers (decoration; the bar below announces the result in words).
        <div className="lesson-done" aria-hidden="true">
          {monLine && <p className="mon-bubble lesson-done-line">{monLine}</p>}
          {run.outOfHearts ? <Mascot pose="worried" size={150} /> : <Mascot pose="cheer" size={150} motion="celebrate" />}
          <p className="lesson-done-title">{run.outOfHearts ? 'Out of hearts' : run.bonus ? 'Bonus round complete!' : DONE_TITLE[run.stage]}</p>
          {run.outOfHearts ? (
            <p className="lesson-done-score">Nothing is lost. Try again any time.</p>
          ) : (
            run.score.total > 0 && (
              <p className="lesson-done-score">
                {run.score.correct} of {run.score.total} correct
              </p>
            )
          )}
        </div>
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
          onMascotLine={setCameraLine}
          onReadyChange={setCameraReady}
          alreadyOpen={camera.started}
          onRunningChange={camera.onRunningChange}
          prototypeNote={cameraTarget?.purpose === 'TRY' && run.sign?.creditSource.verificationStatus === 'PROTOTYPE_SEED'}
        />
      )}
      {run && !run.finished && step?.kind === 'SIGN_IT' && !run.signIt?.cardPick && !cameraOff && !run.answer && (
        // The design (Nov 29): the prompt, the camera, then these (under the camera's status).
        <div className="signit-actions" role="group" aria-labelledby="exercise-prompt">
          {!run.signIt?.shownReference && !hearts && (
            <button type="button" onClick={() => setRun(lessons.showReference())}>
              Show me
            </button>
          )}
          <button type="button" className="link-button" onClick={() => setRun(lessons.useCardPick())}>
            No camera? Pick the picture instead
          </button>
        </div>
      )}
      {offerNickname && (
        <div role="group" aria-labelledby="nickname-offer">
          <p id="nickname-offer">
            <strong>New: sign your nickname!</strong> You finished the alphabet lessons, so you can fingerspell a nickname for
            Mon to greet you by. It stays on this device.
          </p>
          <button type="button" onClick={onChooseNickname}>
            Choose a nickname
          </button>{' '}
          <button
            type="button"
            onClick={() => {
              setOfferDismissed(true);
              backButton.current?.focus();
            }}
          >
            Not now
          </button>
        </div>
      )}
      {run && (
        // Duolingo-style bottom bar: the one announced message (feedback or the summary) beside Continue.
        // Green after a right answer, red after a wrong one; the icon and the words say it too (never colour alone).
        <div className={`step-actions${run.finished ? ' is-summary' : run.answer ? (run.answer.correct ? ' is-correct' : ' is-wrong') : ''}`}>
          <div className="step-mon">
            <span key={`${monPose}-${run.stepIndex}`} className={`step-mon-art${monMotion}`}>
              <Mascot pose={monPose} size={120} />
            </span>
            {/* Mon's speech bubble: alongside, never instead of, the written feedback; always mounted so it is announced. */}
            <p className="mascot-line mon-bubble" aria-live="polite">
              {monLine ? (
                <span key={monLine} className="bubble-pop">
                  <span className="visually-hidden">Mascot: </span>
                  {monLine}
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
            <StatusText text={run.finished ? lessonDone(run) : feedback(run)} />
          </p>
          {run.canGoBack && (
            <>
              <button type="button" ref={stepBackButton} onClick={goBack}>
                Back
              </button>{' '}
            </>
          )}
          {step && (step.kind === 'INTRO' || run.answer) && (
            <button type="button" className="primary success" ref={continueButton} onClick={() => setRun(lessons.continueLesson())}>
              Continue
            </button>
          )}
          {run.outOfHearts && (
            <button type="button" className="primary" onClick={startMaster}>
              Try again
            </button>
          )}
          {run.finished && !run.outOfHearts && skipAction && (
            <button type="button" onClick={skipAction.onStart}>
              {skipAction.label}
            </button>
          )}
          {run.finished && !run.outOfHearts && nextAction && (
            <button type="button" className="primary success" onClick={nextAction.onStart}>
              {nextAction.label}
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
          {run.options.map((option, i) => {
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
                  // Match each sign to its meaning: the alt must not say which meaning a picture belongs to.
                  <img src={picture.src} alt={`Sign picture ${i + 1}`} width={96} />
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
  /** "Bonus round · FSL Alphabet: A–M" over the word (the design; the bar's title is hidden). */
  kicker: string;
  run: LessonRun;
  step: Extract<LessonStep, { kind: 'SPELL_WORD' }>;
  promptRef: RefObject<HTMLHeadingElement | null>;
  byCamera: boolean;
  /** The learner chose no camera: tiles only. */
  cameraOff: boolean;
  onPick: (letterId: string) => void;
  onUseCamera: () => void;
  /** Back to the tiles from the camera. */
  onUseTiles: () => void;
}

/** Fingerspell a word: pick its letters' picture tiles in order, or sign them one by one to the camera. */
function SpellWord({ kicker, run, step, promptRef, byCamera, cameraOff, onPick, onUseCamera, onUseTiles }: SpellWordProps) {
  const spelled = step.word.slice(0, run.spell?.spelledCount ?? 0);
  const next = run.answer ? '' : step.word[spelled.length];
  return (
    <div role="group" aria-labelledby="exercise-prompt" className="spell-word">
      <p className="quiz-kicker" aria-hidden="true">
        {kicker}
      </p>
      <h3 id="exercise-prompt" ref={promptRef} tabIndex={-1}>
        Fingerspell “{step.word}”
      </h3>
      <LetterSlots word={step.word} done={spelled.length} />
      <p className="visually-hidden">
        Spelled so far: {spelled || 'nothing yet'} ({spelled.length} of {step.word.length} letters)
      </p>
      {!run.answer && (
        // The design (Nov 29): the letter to sign next beside the way to switch (camera or tiles).
        <div className="spell-cue-row">
          {next && (
            <p className={byCamera ? 'spell-cue is-camera' : 'spell-cue'} aria-hidden="true">
              {byCamera ? <Hand size={16} /> : 'Pick the hand sign for'} {byCamera ? `Sign ${next}` : <strong>{next}</strong>}
            </p>
          )}
          {!byCamera && !cameraOff && (
            <button type="button" className="quiet-button" onClick={onUseCamera}>
              <Camera aria-hidden="true" size={16} /> Spell with the camera
            </button>
          )}
          {byCamera && (
            <button type="button" className="link-button" onClick={onUseTiles}>
              Use the tiles instead
            </button>
          )}
        </div>
      )}
      {!byCamera && (
      <div className="choices balanced-tiles" role="group" aria-label="Letter tiles" style={{ '--cols': balancedColumns(run.options.length, 5) } as CSSProperties}>
        {run.options.map((option, i) => {
          const picture = pictureOf(option);
          return (
            <button key={option.id} type="button" disabled={run.answer !== null} onClick={() => onPick(option.id)}>
              {/* Fingerspell the word from the pictures: the alt must not name the letter each picture shows. */}
              {picture ? <img src={picture.src} alt={`Picture ${i + 1}`} width={96} /> : option.fslGloss}
            </button>
          );
        })}
      </div>
      )}
    </div>
  );
}
