import { ActivityTopBar } from './ActivityTopBar';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import type { SpeedrunPort, SpeedrunRun } from '../../../ports/inbound/speedrunPort';
import { pictureOf } from './ChoiceExercise';
import { LessonCamera, type CameraTarget } from './LessonCamera';
import { LetterSlots } from './LetterSlots';

export interface SpeedrunViewProps {
  speedrun: SpeedrunPort;
  /** Camera letter checks (the lessons' practice session, with its longer hold). */
  practice: PracticeSessionPort;
  cameraVideo: RefObject<HTMLVideoElement | null>;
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
export default function SpeedrunView({ speedrun, practice, cameraVideo, onBack }: SpeedrunViewProps) {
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

  const start = () => {
    setByCamera(false);
    setRun(speedrun.startSpeedrun({ relaxed }) ?? null);
  };
  const nextId = run?.nextLetter?.id;
  // A camera match signs the next letter. Stable while that letter is asked, so the camera loop keeps running.
  const matched = useCallback(() => {
    if (nextId) setRun(speedrun.signLetter(nextId));
  }, [speedrun, nextId]);
  // The clock pauses while a camera run cannot see a ready hand (spec decision 5).
  const readyChanged = useCallback(
    (ready: boolean) => {
      if (byCamera) setRun(speedrun.setPaused(!ready));
    },
    [speedrun, byCamera],
  );
  const cameraTarget: CameraTarget | null = running && byCamera && run.nextLetter ? { sign: run.nextLetter, purpose: 'SIGN_IT' } : null;
  const seconds = run ? Math.ceil(run.remainingMs / 1000) : 0;

  return (
    <section aria-labelledby="speedrun-heading" className="lesson-screen">
      <ActivityTopBar large
        headingId="speedrun-heading"
        headingRef={heading}
        title="Fingerspell Speedrun"
        leaveLabel="Back to home"
        onLeave={onBack}
        progress={running ? <progress aria-label="Time left" value={run.remainingMs} max={run.durationMs} /> : undefined}
      />
      {!running && (
        <>
          <p>
            Spell as many letters as you can in {relaxed ? '2 minutes' : '60 seconds'}. Words come from a draft list of
            Filipino slang and food words. Prototype letters, pending FSL educator review.
          </p>
          <label>
            <input type="checkbox" checked={relaxed} onChange={(e) => setRelaxed(e.target.checked)} /> Relaxed timing (2 minutes)
          </label>
          <p>
            <button type="button" onClick={start}>
              {run ? 'Play again' : 'Start Speedrun'}
            </button>
          </p>
        </>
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
              <p className="word-sub">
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
          <div className="choices" role="group" aria-label="Letter tiles">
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
      {running && (
        <LessonCamera
          practice={practice}
          cameraVideo={cameraVideo}
          target={cameraTarget}
          reference={null}
          onMatched={matched}
          onReadyChange={readyChanged}
        />
      )}
      {run?.finished && (
        <>
          <h3 ref={resultHeading} tabIndex={-1}>
            Speedrun result
          </h3>
          <p>
            Your best{run.relaxed ? ' (relaxed timing)' : ''} on this device: {run.best} letter{run.best === 1 ? '' : 's'}
            {run.newBest ? ' — new best!' : ''}
          </p>
        </>
      )}
      {run && (
        <div className="step-actions">
          <p role="status">{run.finished ? resultLine(run) : triedLine(run)}</p>
        </div>
      )}
    </section>
  );
}
