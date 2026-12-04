import { ActivityTopBar } from './ActivityTopBar';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import { isCameraScorable } from '../../../domain/lesson/lessonSteps';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import type { SpeedrunPort, SpeedrunRun } from '../../../ports/inbound/speedrunPort';
import { CameraConsentDialog, useCameraChoice } from './CameraChoice';
import { CameraHelp } from './CameraHelp';
import { pictureOf } from './ChoiceExercise';
import { LessonCamera, type CameraTarget } from './LessonCamera';
import { balancedColumns, LetterSlots } from './LetterSlots';
import { Mascot } from './Mascot';

export interface SpeedrunViewProps {
  speedrun: SpeedrunPort;
  /** Camera letter checks (the lessons' practice session, with its longer hold). */
  practice: PracticeSessionPort;
  cameraVideo: RefObject<HTMLVideoElement | null>;
  /** The alphabet letters: the camera chosen before a run opens on one, so the run's clock never counts the permission prompt. */
  letters: readonly FslSignItem[];
  onBack: () => void;
}

/** 42 -> "0:42". */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** How often the countdown is redrawn; the run's clock itself is read from the injected time source. */
const TICK_MS = 250;
const LABEL = 'prototype run, draft word list, not a verified FSL result';

const triedLine = (run: SpeedrunRun) => (run.lastTry === null ? '' : run.lastTry.correct ? 'Correct' : 'Not the next letter — try again');
const resultLine = (run: SpeedrunRun) =>
  `${run.lettersSigned} letter${run.lettersSigned === 1 ? '' : 's'} signed, ${run.wordsDone} word${run.wordsDone === 1 ? '' : 's'} — ${run.rank}` +
  `${run.relaxed ? ' (relaxed timing)' : ''} (${LABEL})`;

/** The 60-second Fingerspell Speedrun: spell words letter by letter, by picture tiles or the camera, against a clock. */
export default function SpeedrunView({ speedrun, practice, cameraVideo, letters, onBack }: SpeedrunViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const wordHeading = useRef<HTMLHeadingElement>(null);
  const [relaxed, setRelaxed] = useState(false);
  const [run, setRun] = useState<SpeedrunRun | null>(null);
  const [byCamera, setByCamera] = useState(false);
  const running = run !== null && !run.finished;

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (run?.finished) resultHeading.current?.focus();
  }, [run?.finished]);
  // A finished word replaces the tiles (and the focused one): move focus to the new word so it is never lost.
  const wordsDone = run?.wordsDone ?? 0;
  useEffect(() => {
    if (wordsDone > 0) wordHeading.current?.focus();
  }, [wordsDone]);
  // The countdown: read the run's clock a few times a second while it runs.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setRun(speedrun.tick()), TICK_MS);
    return () => clearInterval(timer);
  }, [running, speedrun]);

  // A new run keeps the way of spelling the last one ended with (tiles or the camera).
  const start = () => setRun(speedrun.startSpeedrun({ relaxed }) ?? null);
  // The camera is chosen before the clock starts (user request after the HCI demo, Dec 4): from Start Speedrun, in the
  // Boss Fight's dialog; Play again keeps the choice.
  const [cameraOff, setCameraOff] = useState(false);
  const [asking, setAsking] = useState(false);
  const cameraOffChange = useCallback((off: boolean) => {
    setCameraOff(off);
    setByCamera(!off);
  }, []);
  const choice = useCameraChoice(practice, letters.find(isCameraScorable), cameraOffChange, () => wordHeading.current?.focus());
  const decided = choice.started || cameraOff;
  const begin = () => (decided ? start() : setAsking(true));
  const runWithCamera = async () => {
    await choice.start();
    setAsking(false);
    start();
  };
  const runWithout = () => {
    choice.continueWithout();
    setAsking(false);
    start();
  };
  const nextId = run?.nextLetter?.id;
  // A camera match signs the next letter. Stable while that letter is asked, so the camera loop keeps running.
  const matched = useCallback(() => {
    if (nextId) setRun(speedrun.signLetter(nextId));
  }, [speedrun, nextId]);
  // The clock pauses while a camera run cannot see a ready hand (spec decision 5).
  const readyChanged = useCallback(
    (ready: boolean) => {
      if (byCamera && running) setRun(speedrun.setPaused(!ready));
    },
    [speedrun, byCamera, running],
  );
  // Each letter is its own ask: a word that starts with the letter the last one ended on gets a fresh check.
  const cameraTarget: CameraTarget | null =
    running && byCamera && run.nextLetter ? { sign: run.nextLetter, purpose: 'SIGN_IT', attempt: run.lettersSigned } : null;
  const seconds = run ? Math.ceil(run.remainingMs / 1000) : 0;

  return (
    <section aria-labelledby="speedrun-heading" className="lesson-screen">
      <ActivityTopBar large
        headingId="speedrun-heading"
        headingRef={heading}
        title="Fingerspell Speedrun"
        leaveLabel="Back to home"
        onLeave={onBack}
      />
      {!running && (
        <div className="boss-setup speedrun-setup">
          {run?.finished ? (
            // The result first, centred like a finished lesson's (user review after the HCI demo, Dec 4: it sat under
            // the whole setup); the bar below still announces it in words.
            <div className="lesson-done speedrun-done">
              <Mascot pose="cheer" size={150} motion="celebrate" />
              <h3 ref={resultHeading} tabIndex={-1} className="lesson-done-title">
                Speedrun result
              </h3>
              <p className="lesson-done-score" aria-hidden="true">
                {run.lettersSigned} letter{run.lettersSigned === 1 ? '' : 's'} signed
              </p>
              <p>
                Your best{run.relaxed ? ' (relaxed timing)' : ''} on this device: {run.best} letter{run.best === 1 ? '' : 's'}
                {run.newBest ? ' — new best!' : ''}
              </p>
            </div>
          ) : (
            <div className="boss-intro">
              <Mascot pose="cheer" size={96} motion="settle" />
              <p>
                Spell as many letters as you can in {relaxed ? '2 minutes' : '60 seconds'}. Words come from a draft list of
                Filipino slang and food words. Prototype letters, pending FSL educator review.
              </p>
            </div>
          )}
          <label className="option-card switch-card">
            <span className="switch-text">
              <span className="switch-title">Relaxed timing (2 minutes)</span>
            </span>
            <input type="checkbox" className="switch" checked={relaxed} onChange={(e) => setRelaxed(e.target.checked)} />
          </label>
          <div className="setup-cta-row">
            <button type="button" className="primary boss-start" onClick={begin}>
              {run ? 'Play again' : 'Start Speedrun'}
            </button>
          </div>
        </div>
      )}
      {running && (
        <div role="group" aria-labelledby="speedrun-word" className="lesson-stage">
          {/* The design (Nov 29): a countdown ring beside the word; the written time stays for screen readers. */}
          <div className="speedrun-hero">
            <span className="timer-ring" aria-hidden="true">
              <svg viewBox="0 0 92 92" width="92" height="92">
                <circle cx="46" cy="46" r="40" className="timer-track" />
                <circle
                  cx="46"
                  cy="46"
                  r="40"
                  className="timer-fill"
                  strokeDasharray={`${(run.remainingMs / run.durationMs) * 2 * Math.PI * 40} ${2 * Math.PI * 40}`}
                />
              </svg>
              <span className="timer-text">
                <span className="timer-value">{clock(seconds)}</span>
                <span className="timer-unit">Left</span>
              </span>
            </span>
            <div className="word-col">
              <p className="word-kicker">Word {run.wordsDone + 1}</p>
              <h3 id="speedrun-word" ref={wordHeading} tabIndex={-1}>
                Fingerspell “{run.word}”
              </h3>
              <p className={run.paused ? 'word-sub' : 'word-sub visually-hidden'}>
                Time left: {seconds} s{run.paused ? ' — paused until the camera sees your hand' : ''}
              </p>
            </div>
          </div>
          <LetterSlots word={run.word} done={run.signed.length} />
          <p>
            Spelled so far: {run.signed || 'nothing yet'} · Letters signed: {run.lettersSigned}
          </p>
          {byCamera ? (
            // Tiles stay hidden while signing: the clock may be paused for the camera, and must not be gamed.
            <button
              type="button"
              onClick={() => {
                setByCamera(false);
                setRun(speedrun.setPaused(false));
              }}
            >
              Use the tiles instead
            </button>
          ) : (
            <button type="button" onClick={() => setByCamera(true)}>
              Spell with the camera
            </button>
          )}
          {!byCamera && (
          <div className="choices balanced-tiles" role="group" aria-label="Letter tiles" style={{ '--cols': balancedColumns(run.tiles.length, 5) } as CSSProperties}>
            {run.tiles.map((tile) => {
              const picture = pictureOf(tile);
              return (
                <button key={tile.id} type="button" onClick={() => setRun(speedrun.signLetter(tile.id))}>
                  {picture ? <img src={picture.src} alt={picture.description} width={96} /> : tile.fslGloss}
                </button>
              );
            })}
          </div>
          )}
        </div>
      )}
      {/* Mounted for the whole screen: the camera chosen before a run keeps running for Play again. */}
      <LessonCamera
        practice={practice}
        cameraVideo={cameraVideo}
        target={cameraTarget}
        reference={null}
        onMatched={matched}
        onReadyChange={readyChanged}
        alreadyOpen={choice.started}
        onRunningChange={choice.onRunningChange}
      />
      {choice.note && (
        <div className="callout callout-warn">
          <p>{choice.note}</p>
          <CameraHelp open />
        </div>
      )}
      {asking && (
        <CameraConsentDialog
          title="Use the camera in this Speedrun?"
          lead="With the camera you fingerspell each letter, and the clock waits until it sees your hand. Without it, you pick picture tiles. The clock starts after you choose."
          confirmLabel="Use the camera"
          declineLabel="Continue without the camera"
          starting={choice.starting}
          onConfirm={runWithCamera}
          onDecline={runWithout}
          later={{ label: 'Cancel', onClick: () => setAsking(false) }}
          onShow={choice.prepare}
          hands={practice}
        />
      )}
      {run && (
        <div className={`step-actions${run.finished || triedLine(run) ? '' : ' is-quiet'}`}>
          <p role="status">{run.finished ? resultLine(run) : triedLine(run)}</p>
        </div>
      )}
    </section>
  );
}
