import { BookOpen, Info, Pause, ShieldCheck, SkipForward, Timer } from 'lucide-react';
import { ActivityTopBar } from './ActivityTopBar';
import { Mascot } from './Mascot';
import { MilestoneSpotlight } from './MilestoneSpotlight';
import { BadgeArt } from './BadgeArt';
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
  /** Mon's line when a letter is signed (the lessons' "correct" lines, in the learner's tone). */
  cheer?: () => string;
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
  a.practiceHand === b.practiceHand &&
  a.advice?.code === b.advice?.code &&
  Math.round(a.holdProgress * 20) === Math.round(b.holdProgress * 20);

/**
 * The Alphabet Finale: sign every letter A to Z with the camera, with or without cue cards (reference photo and
 * target hand). The privacy notice and Enable camera come first, every time; Skip letter never lets a target block it.
 */
export default function AlphabetFinaleView({ finale, practice, cameraVideo, cheer, onBack }: AlphabetFinaleViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cueCards, setCueCards] = useState(true);
  const [run, setRun] = useState<FinaleRun | null>(null);
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | undefined>();
  const [gettingReady, setGettingReady] = useState(false);
  // The last move (a letter signed or skipped) and Mon's line for it: picked once, kept until the next move.
  const [lastMove, setLastMove] = useState<'SIGNED' | 'SKIPPED' | null>(null);
  const [monLine, setMonLine] = useState<string | null>(null);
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

  /** Shows `next` (after `move`); a letter still to sign gets a fresh attempt after the get-ready pause. */
  const show = (next: FinaleRun, move: 'SIGNED' | 'SKIPPED' | null = null) => {
    live.current.run = next;
    setRun(next);
    setLastMove(move);
    setMonLine(move === 'SIGNED' && cheer ? cheer() : null);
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
      if (next.completed) show(finale.letterMatched(letter.id), 'SIGNED');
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
  // The learner's signing hand (asked with the camera notice; changed with the toggle during the run).
  const hand = (snapshot?.practiceHand ?? practice.preferredHand()) === 'LEFT' ? 'left' : 'right';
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
  // Mon in the bottom bar while the run plays (still while the camera checks; a pop for a signed letter).
  const monPose = gettingReady && lastMove === 'SIGNED' ? 'thumbs-up' : 'sign';
  /** The A–Z strip: signed letters filled, skipped ones struck through, the one to sign now marked. */
  const strip = run && (
    <ol className="finale-strip" aria-hidden="true">
      {run.letters.map((l, i) => {
        const done = i < run.position - 1;
        const skipped = done && run.skipped.some((s) => s.id === l.id);
        const state = !done ? (i === run.position - 1 && !run.finished ? 'is-current' : '') : skipped ? 'is-skipped' : 'is-signed';
        const fresh = done && i === run.position - 2 && lastMove !== null && !run.finished ? ' is-new' : '';
        return (
          <li key={l.id} className={`${state}${fresh}`.trim() || undefined}>
            {l.fslGloss}
          </li>
        );
      })}
    </ol>
  );
  const trail = run && `Signed: ${run.signed.length ? glosses(run.signed) : 'none'} · Skipped: ${run.skipped.length ? glosses(run.skipped) : 'none'}`;
  const record = finale.record();
  // The No cue cards choice as the games' switch card (Relaxed timing's): the whole card toggles it; the line under its
  // name is its description.
  const cueToggle = (
    <label className="option-card switch-card">
      <span className="switch-text">
        <span className="switch-title" id="cue-name">
          No cue cards
        </span>
        <span className="option-help" id="cue-detail">
          Sign from memory: hide the reference photo and the target hand outline.
        </span>
      </span>
      <input
        type="checkbox"
        className="switch"
        checked={!cueCards}
        aria-labelledby="cue-name"
        aria-describedby="cue-detail"
        onChange={(e) => setCueCards(!e.target.checked)}
      />
    </label>
  );

  return (
    <section aria-labelledby="finale-heading" className="lesson-screen">
      {/* While a run plays the bar shows only the progress, like a lesson's or a Boss Fight's (the title stays for screen
          readers): on phones the large title squeezed the progress to a stub. */}
      <ActivityTopBar large
        quietTitle={playing && letter !== null}
        headingId="finale-heading"
        headingRef={heading}
        title="Alphabet Finale"
        leaveLabel="Back"
        onLeave={onBack}
        progress={playing && letter ? <progress aria-label="Alphabet progress" value={run.position - 1} max={run.total} /> : undefined}
        count={playing && letter ? `${run.position - 1} / ${run.total}` : undefined}
      />
      {running && <p className="proto-pill finale-proto">{PROTOTYPE_BADGE}</p>}
      {!running && (
        // The games' setup (user review after the HCI demo, Dec 4: the Finale had missed the UI audits): one centred
        // column like the Speedrun and the Boss Fight — Mon beside the goal, three plain rules, the No cue cards switch,
        // the prototype label beside Enable camera, then help and the way round.
        <div className="boss-setup finale-setup">
          <div className="boss-intro">
            <Mascot pose="fierce" size={96} />
            <p>
              You have beaten both alphabet Boss Fights. Now sign all {run?.total ?? 26} letters in a row, from A to Z, with your{' '}
              {hand} hand.
            </p>
          </div>
          <ul className="boss-rules">
            <li>
              <span className="rule-icon" aria-hidden="true">
                <Timer size={18} />
              </span>
              <span>
                <strong>Hold each 2 seconds</strong> <span>Hold each letter still for 2 seconds with your {hand} hand.</span>
              </span>
            </li>
            <li>
              <span className="rule-icon" aria-hidden="true">
                <Pause size={18} />
              </span>
              <span>
                <strong>Short pause between</strong> <span>A short pause follows on purpose, so you can get ready. The site is not lagging.</span>
              </span>
            </li>
            <li>
              <span className="rule-icon" aria-hidden="true">
                <SkipForward size={18} />
              </span>
              <span>
                <strong>Skip if stuck</strong> <span>Skip any letter that will not match. Clear with 3 skips or fewer.</span>
              </span>
            </li>
          </ul>
          {!playing && cueToggle}
          <div className="setup-cta-row">
            <div className="finale-captions">
              <p className="prototype-badge">
                <Info aria-hidden="true" size={13} /> {PROTOTYPE_BADGE}
              </p>
              <p className="finale-note">How fast the camera reads your hand depends on your device.</p>
            </div>
            <button type="button" className="primary boss-start" onClick={() => (consented ? enableCamera() : setAsking(true))} disabled={starting}>
              {starting ? 'Starting camera…' : snapshot?.camera === 'FAILED' ? 'Try camera again' : 'Enable camera'}
            </button>
          </div>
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
              hands={practice}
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
          <BadgeArt art="alphabet-finale" variant="medal" size={168} className="badge-spotlight-art" />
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
          {strip}
          {/* The strip shows the skipped letters struck through; the same, written, for screen readers (the strip is hidden). */}
          <p className="visually-hidden">Skipped: {run.skipped.length ? glosses(run.skipped) : 'none'}</p>
          {run.result.newBest && <p>New best time with no cue cards: {clockTime(run.result.timeMs)}</p>}
          {record.bestMs > 0 && !run.result.newBest && <p>Best time with no cue cards: {clockTime(record.bestMs)}</p>}
          <p className="finale-proto-note">({RESULT_LABEL})</p>
          {running && cueToggle}
        </div>
      )}
      {playing && letter && (
        // The run (the design pass, Dec 1): the letter to sign as a big tile, where it falls in A to Z, then the
        // lessons' camera check (labelled frames, the hold in a status card) and Mon in the bottom bar.
        <div className="finale-run">
          <p className="finale-position">
            Letter {run.position} of {run.total}
            <span className="visually-hidden">: {letter.fslGloss}</span>
          </p>
          <p key={letter.id} className="finale-letter" aria-hidden="true">
            {letter.fslGloss}
          </p>
          {strip}
          <p className="visually-hidden">{trail}</p>
          {/* With cue cards the frames' own labels say what the lines are; from memory, say so here. */}
          {!run.cueCards && <p className="finale-guide">No cue cards: sign each letter from memory. The solid line is your hand.</p>}
        </div>
      )}
      {/* Reference and camera side by side, centred (stacked on narrow screens); both mirrored so they compare directly.
          Hidden (still mounted: the camera keeps its element) until the camera runs, so the setup centres alone. */}
      <div className="lesson-camera finale-camera" hidden={!running}>
        <div className="compare">
          {photo && letter && (
            <div className="compare-item">
              <p className="compare-label" aria-hidden="true">
                Reference photo <span>Mirrored, like the camera</span>
              </p>
              <img src={photo} alt={`Reference photo for ${letter.englishMeaning}`} width={260} className="mirrored-preview" />
            </div>
          )}
          <div className="compare-item" hidden={!running || !playing}>
            <p className="compare-label" aria-hidden="true">
              Your camera <span>Browser only · not recorded</span>
            </p>
            <div className="camera-stage">
              <video ref={cameraVideo} className="mirrored-preview" hidden={!running || !playing} autoPlay muted playsInline />
              {running && playing && <GhostHandCanvas ref={canvas} />}
              {running && playing && (
                <>
                  <span className="cam-chip" aria-hidden="true">
                    <ShieldCheck size={12} /> Mirrored · Not recorded
                  </span>
                  <span className="cam-legend" aria-hidden="true">
                    {run.cueCards ? (
                      <span>
                        <span className="legend-dash" /> Target hand
                      </span>
                    ) : (
                      <span />
                    )}
                    <span>
                      <span className="legend-solid" /> Your hand
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        {running && playing && (
          <div className="camera-status-row">
            <div className="camera-status-main">
              {/* The pause between letters is on purpose: said so, so it never reads as the site lagging (user review). */}
              <p aria-live="polite">
                {gettingReady
                  ? 'A short pause on purpose, so you can get ready.'
                  : snapshot.handMismatch
                    ? `Use your ${hand} hand, or change the practice hand.`
                    : (snapshot.advice?.tip ?? '')}
              </p>
              <p className="hold-text">Hold progress: {Math.round(snapshot.holdProgress * 100)}%</p>
              <progress className="hold-bar" aria-label="Hold progress" value={snapshot.holdProgress} max={1} />
            </div>
            {/* The lessons' hand toggle (user review after the HCI demo, Dec 3): left-handed signers can play too. */}
            <div className="camera-status-actions">
              <button
                type="button"
                className="hand-toggle"
                aria-pressed={snapshot.practiceHand === 'LEFT'}
                onClick={() => setSnapshot(practice.setPracticeHand(snapshot.practiceHand === 'LEFT' ? 'RIGHT' : 'LEFT'))}
              >
                Practice with left hand
              </button>
            </div>
          </div>
        )}
      </div>
      {/* Before the camera runs the bar only speaks (starting, a camera problem, paused): quiet while it has nothing. */}
      <div className={`step-actions${!running && !status ? ' is-quiet' : ''}`}>
        {running && playing && (
          <div className="step-mon">
            <span key={`${monPose}-${run.position}`} className={`step-mon-art${monPose === 'thumbs-up' ? ' is-pop' : ''}`}>
              <Mascot pose={monPose} size={120} />
            </span>
            {/* Mon's speech bubble: alongside, never instead of, the written status; always mounted so it is announced. */}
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
        )}
        <p role="status">{status}</p>
        {running && playing && (
          <>
            <button type="button" onClick={() => show(finale.skipLetter(), 'SKIPPED')}>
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
