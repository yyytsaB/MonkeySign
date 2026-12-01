import { BookOpen, Pause, SkipForward, Timer, Trophy } from 'lucide-react';
import { ActivityTopBar } from './ActivityTopBar';
import { Mascot } from './Mascot';
import { MilestoneSpotlight, PlaceholderMedal } from './MilestoneSpotlight';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { AlphabetFinalePort, FinaleRun } from '../../../ports/inbound/alphabetFinalePort';
import type { PracticeSessionPort, PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import { drawGhostHand, GhostHandCanvas } from './GhostHandCanvas';
import { CameraConsentDialog } from './CameraChoice';
import { CameraHelp } from './CameraHelp';
import { CAMERA_PAUSED, cameraAdvice } from './CameraHelp';

export interface AlphabetFinaleViewProps {
  finale: AlphabetFinalePort;
  /** The run's practice session (2 s lock-in hold). */
  practice: PracticeSessionPort;
  /** Live camera element handed to the camera adapter by the composition root. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
  onBack: () => void;
}

/** After each letter: time to read the next one and change the hand before scoring resumes (as in the team run). */
const GET_READY_MS = 1500;
const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';
const RESULT_LABEL = 'prototype run, not a verified FSL result';
const CAMERA_STARTING = 'Starting the camera and hand tracker… this can take a few seconds.';

const photoOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;
const glosses = (signs: readonly FslSignItem[]) => signs.map((s) => s.fslGloss).join(' ');
const clockTime = (ms: number) => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
/** Re-render only when something shown changes (the hold bar in 5 % steps); the canvas draws every frame on its own. */
const sameShown = (a: PracticeSnapshot, b: PracticeSnapshot) =>
  a.signId === b.signId &&
  a.camera === b.camera &&
  a.handMismatch === b.handMismatch &&
  a.advice?.code === b.advice?.code &&
  Math.round(a.holdProgress * 20) === Math.round(b.holdProgress * 20);

/**
 * The Alphabet Finale: sign every letter A to Z with the camera, with or without cue cards (reference photo and
 * target hand). The privacy notice and Enable camera come first, every time; Skip letter never lets a target block it.
 */
export default function AlphabetFinaleView({ finale, practice, cameraVideo, onBack }: AlphabetFinaleViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cueCards, setCueCards] = useState(true);
  const [run, setRun] = useState<FinaleRun | null>(null);
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | undefined>();
  const [gettingReady, setGettingReady] = useState(false);
  // The permission prompt and the hand tracker download can take seconds: say so, and allow one start at a time.
  const [starting, setStarting] = useState(false);
  // The camera loop reads the live run and pause without re-subscribing on every letter.
  const live = useRef<{ run: FinaleRun | null; readyAt: number }>({ run: null, readyAt: 0 });
  const running = snapshot?.camera === 'RUNNING';
  const playing = run !== null && !run.finished;
  // The first clear: the milestone spotlight (the animation pass, Dec 1), once, before the result; focus then goes to
  // the result (once the dialog is gone: nothing behind a modal dialog takes focus).
  const [spotlit, setSpotlit] = useState(false);
  useEffect(() => {
    if (spotlit) resultHeading.current?.focus();
  }, [spotlit]);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (run?.finished) resultHeading.current?.focus();
  }, [run?.finished]);

  // The camera opens on the first letter before any run starts (this run is replaced once the camera runs, so its
  // clock never counts the permission prompt); leaving the finale stops the camera.
  useEffect(() => {
    const first = finale.start({ cueCards: true })?.letter;
    if (first) setSnapshot(practice.open(first.id));
    return () => practice.close();
  }, [finale, practice]);

  // A hidden or unloading page stops the camera; coming back needs Enable camera (never auto-restarts).
  useEffect(() => {
    const interrupt = () => setSnapshot(practice.interrupt());
    const onVisibility = () => document.visibilityState === 'hidden' && interrupt();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', interrupt);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', interrupt);
    };
  }, [practice]);

  /** Shows `next`; a letter still to sign gets a fresh attempt after the get-ready pause. */
  const show = (next: FinaleRun) => {
    live.current.run = next;
    setRun(next);
    if (!next.letter) return;
    live.current.readyAt = performance.now() + GET_READY_MS;
    setGettingReady(true);
    const fresh = practice.continueWith(next.letter.id);
    if (fresh) setSnapshot(fresh);
  };
  const begin = () => {
    const next = finale.start({ cueCards });
    if (next) show(next);
  };

  useEffect(() => {
    if (!running || !playing) return;
    let frameId = 0;
    const loop = (now: number) => {
      const at = live.current;
      const letter = at.run?.letter;
      // Nothing is sampled or scored during the get-ready pause, so a held previous letter cannot carry over.
      if (!letter || now < at.readyAt) {
        frameId = requestAnimationFrame(loop);
        return;
      }
      if (at.readyAt) {
        at.readyAt = 0; // the pause just ended: one state update, not one per frame
        setGettingReady(false);
      }
      const next = practice.sampleFrame(now);
      if (canvas.current) drawGhostHand(canvas.current, next, letter, at.run?.cueCards ?? true);
      setSnapshot((shown) => (shown && sameShown(shown, next) ? shown : next));
      if (next.completed) show(finale.letterMatched(letter.id));
      frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, [running, playing, practice, finale]);

  // The privacy notice is read once, in the consent dialog, before the first permission request.
  const [consented, setConsented] = useState(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    practice.prepareCamera(); // the hand tracker downloads while the rules are read (S1)
  }, [practice]);
  const enableCamera = async () => {
    setAsking(false);
    setConsented(true);
    setStarting(true);
    try {
      const next = await practice.enableCamera();
      setSnapshot(next);
      if (next.camera === 'RUNNING' && !live.current.run) begin(); // the run's clock starts once the camera runs
    } finally {
      setStarting(false);
    }
  };

  const letter = run?.letter ?? null;
  const status = run?.finished
    ? `${run.signed.length} of ${run.total} letters signed, ${run.skipped.length} skipped, in ${clockTime(run.result?.timeMs ?? 0)} — ${run.cueCards ? 'with cue cards' : 'no cue cards'}`
    : starting
      ? CAMERA_STARTING
      : snapshot?.camera === 'FAILED'
        ? cameraAdvice(snapshot.cameraFailure)
        : snapshot?.camera === 'STOPPED'
          ? CAMERA_PAUSED
          : letter && gettingReady
            ? `Get ready for ${letter.englishMeaning}`
            : letter
              ? `Sign ${letter.englishMeaning}`
              : '';
  const photo = playing && run.cueCards && letter ? photoOf(letter) : undefined;
  const record = finale.record();
  // The No cue cards choice as a card (the Neon pass 4 design): the whole card toggles it; the line under its name
  // is its description.
  const cueToggle = (
    <label className="cue-card">
      <input
        type="checkbox"
        checked={!cueCards}
        aria-labelledby="cue-name"
        aria-describedby="cue-detail"
        onChange={(e) => setCueCards(!e.target.checked)}
      />
      <span>
        <strong id="cue-name">No cue cards</strong>
        <span id="cue-detail">Sign from memory: hide the reference photo and the target hand outline.</span>
      </span>
    </label>
  );

  return (
    <section aria-labelledby="finale-heading" className="lesson-screen">
      <ActivityTopBar large
        headingId="finale-heading"
        headingRef={heading}
        title="Alphabet Finale"
        leaveLabel="Back"
        onLeave={onBack}
        progress={playing && letter ? <progress aria-label="Alphabet progress" value={run.position - 1} max={run.total} /> : undefined}
      />
      {running && <p className="proto-pill finale-proto">{PROTOTYPE_BADGE}</p>}
      {!running && (
        <div className="finale-start">
          {/* The Neon pass 4 briefing: what it is, three rules, the No cue cards choice, then help and the way round. */}
          <div className="finale-top">
            <div>
              <p className="proto-pill">{PROTOTYPE_BADGE}</p>
              <p className="finale-lead">
                <span className="finale-trophy" aria-hidden="true">
                  <Trophy size={24} />
                </span>
                You have beaten both alphabet Boss Fights. Now sign all {run?.total ?? 26} letters in a row, from A to Z, with your
                right hand.
              </p>
            </div>
            <Mascot pose="fierce" size={96} />
          </div>
          <ul className="finale-rules">
            <li>
              <Timer aria-hidden="true" size={18} />
              <strong>Hold each 2 seconds</strong>
              <span>Hold each letter still for 2 seconds with your right hand.</span>
            </li>
            <li>
              <Pause aria-hidden="true" size={18} />
              <strong>Short pause between</strong>
              <span>A short pause follows on purpose, so you can get ready. The site is not lagging.</span>
            </li>
            <li>
              <SkipForward aria-hidden="true" size={18} />
              <strong>Skip if stuck</strong>
              <span>Skip any letter that will not match. Clear with 3 skips or fewer.</span>
            </li>
          </ul>
          {!playing && cueToggle}
          <p className="finale-note">
            The letter targets are unreviewed prototypes. How fast the camera reads your hand depends on your device.
          </p>
          <div className="finale-links">
            <CameraHelp open={snapshot?.camera === 'FAILED'} />
            <a href="/?module=alphabet-a-m">
              <BookOpen aria-hidden="true" size={16} /> Practise the alphabet without a camera
            </a>
          </div>
          {asking && (
            <CameraConsentDialog
              title="Turn on the camera?"
              lead="The Alphabet Finale is signed to the camera, letter by letter. Nothing is recorded or saved."
              confirmLabel="Use the camera"
              declineLabel="Not now"
              starting={starting}
              onConfirm={enableCamera}
              onDecline={() => setAsking(false)}
              onShow={practice.prepareCamera}
            />
          )}
        </div>
      )}
      {run?.finished && run.result?.firstClear && !spotlit && (
        <MilestoneSpotlight
          kicker="Alphabet complete"
          title="Alphabet Finale"
          stats={`26 letters in ${clockTime(run.result.timeMs)} · ${run.skipped.length ? `${run.skipped.length} skipped` : 'none skipped'}`}
          onContinue={() => setSpotlit(true)}
        >
          <PlaceholderMedal />
        </MilestoneSpotlight>
      )}
      {run?.finished && run.result && (
        <div className={run.result.cleared ? 'finale-result is-clear' : 'finale-result'}>
          <Mascot pose={run.result.cleared ? 'cheer' : 'worried'} size={106} />
          <h3 ref={resultHeading} tabIndex={-1}>
            Finale result
          </h3>
          {run.result.firstClear && <p className="finale-banner is-win">Alphabet complete! First clear bonus: 20 Barya.</p>}
          {!run.result.cleared && <p className="finale-banner">So close — clear it with 3 skips or fewer.</p>}
          <p>Skipped: {run.skipped.length ? glosses(run.skipped) : 'none'}</p>
          {run.result.newBest && <p>New best time with no cue cards: {clockTime(run.result.timeMs)}</p>}
          {record.bestMs > 0 && !run.result.newBest && <p>Best time with no cue cards: {clockTime(record.bestMs)}</p>}
          <p className="finale-proto-note">({RESULT_LABEL})</p>
          {running && cueToggle}
        </div>
      )}
      {playing && letter && (
        <div className="finale-run">
          <p className="finale-position">
            Letter {run.position} of {run.total}: {letter.fslGloss}
          </p>
          <p className="finale-trail">
            Signed: {run.signed.length ? glosses(run.signed) : 'none'} · Skipped: {run.skipped.length ? glosses(run.skipped) : 'none'}
          </p>
          {running && (
            <p aria-live="polite">{snapshot.handMismatch ? 'Use your right hand.' : (snapshot.advice?.tip ?? '')}</p>
          )}
        </div>
      )}
      {/* Reference and camera side by side, centred (stacked on narrow screens); both mirrored so they compare directly. */}
      <div className="compare finale-compare">
        {photo && letter && <img src={photo} alt={`Reference photo for ${letter.englishMeaning}`} width={240} className="mirrored-preview" />}
        <div className="camera-stage">
          <video ref={cameraVideo} className="mirrored-preview" hidden={!running || !playing} autoPlay muted playsInline />
          {running && playing && <GhostHandCanvas ref={canvas} />}
        </div>
      </div>
      {running && playing && (
        <div className="finale-hold">
          <p>
            <span>Hold</span> <span>{Math.round(snapshot.holdProgress * 100)}%</span>
          </p>
          <progress aria-label="Hold progress" value={snapshot.holdProgress} max={1} />
        </div>
      )}
      {/* The pause between letters is on purpose: said so, so it never reads as the site lagging (user review, Dec 1). */}
      {playing && gettingReady && <p className="finale-pause-note">A short pause on purpose, so you can get ready.</p>}
      {playing && (
        <p className="finale-guide">
          {run.cueCards
            ? 'Guide: dashed line is the target hand, solid line is your hand. The reference photo is shown mirrored.'
            : 'No cue cards: the solid line is your hand. Sign the letter from memory.'}
        </p>
      )}
      <div className="step-actions">
        <p role="status">{status}</p>
        {!running && (
          <button type="button" className="primary" onClick={() => (consented ? enableCamera() : setAsking(true))} disabled={starting}>
            {starting ? 'Starting camera…' : snapshot?.camera === 'FAILED' ? 'Try camera again' : 'Enable camera'}
          </button>
        )}
        {running && playing && (
          <>
            <button type="button" onClick={() => show(finale.skipLetter())}>
              Skip letter
            </button>{' '}
            <button type="button" onClick={begin}>
              Restart from A
            </button>
          </>
        )}
        {running && run?.finished && (
          <button type="button" onClick={begin}>
            Play again
          </button>
        )}
      </div>
    </section>
  );
}
