import type { FslSignItem, HandednessMode, RawLandmarkFrame } from '../../domain/content/catalog.types';
import { advanceCadenceWatchdog, INITIAL_CADENCE_WATCHDOG, type CadenceWatchdogState } from '../../domain/pose/cadenceWatchdog';
import { advanceLetterReader, continueLetterReader, INITIAL_LETTER_READER, matchLetters, type LetterReaderState, type LetterTarget } from '../../domain/pose/letterReader';
import { evaluateFrameQuality, requireBothHands } from '../../domain/pose/environmentCheck';
import { checkOtherHand, pickHands, type SeenHand } from '../../domain/pose/otherHand';
import { advanceMotionState, INITIAL_MOTION_STATE, isReadyToMove, otherHandNeeded, type MotionMachineState } from '../../domain/pose/motionScorer';
import { advanceHoldState, INITIAL_HOLD_STATE, type HoldConfig, type HoldMachineState } from '../../domain/pose/poseHoldMachine';
import { normalizeLandmarks, scorePoseSimilarity, type NormalizedPose, type PoseScoreResult } from '../../domain/pose/poseMath';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { FallbackReason, PracticeSessionPort, PracticeSnapshot } from '../../ports/inbound/practiceSessionPort';
import type { HandTrackerPort, PracticeObservation, TrackerStartFailure } from '../../ports/outbound/handTrackerPort';
import type { HandPreferencePort } from '../../ports/outbound/handPreferencePort';

/**
 * Approved F2 hold defaults; the jitter grace widened from 150 to 250 ms after the HCI demo (Dec 3, 2026: letters were
 * hard to hold on a busy laptop). The grace only pauses a hold, it never adds time, so it is no easier to pass.
 */
const HOLD_CONFIG: HoldConfig = { passThreshold: 0.85, minimumFingerAgreement: 0.75, holdDurationMs: 400, graceDurationMs: 250 };
/** A frame without a scoreable hand (lost for a moment, low light, the other hand): a miss, never a match. */
const NO_SCORE: PoseScoreResult = { score: 0, perFinger: { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 }, passes: false };

/** Continuity limits relative to the current cadence: 160/200ms normally, 250/312.5ms on a slow device. */
const MAX_INFERENCE_INTERVALS = 2;
const MAX_GAP_INTERVALS = 2.5;
/** A discontinuity during motion counts as a loss longer than any grace: never invented time. */
const DISCONTINUITY_MS = Number.MAX_SAFE_INTEGER;

/** A normalization/scoring error becomes null (no usable sample) instead of escaping the camera loop. */
function safely<T>(compute: () => T): T | null {
  try {
    return compute();
  } catch {
    return null;
  }
}

const isTime = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
/** Valid timing, inference within the limit, and a positive start-to-start gap within the limit. */
function isContinuous(o: PracticeObservation, lastTimestampMs: number | null, intervalMs: number): boolean {
  if (!isTime(o.timestampMs) || !isTime(o.inferenceMs) || o.inferenceMs > MAX_INFERENCE_INTERVALS * intervalMs) return false;
  const gap = lastTimestampMs === null ? 0 : o.timestampMs - lastTimestampMs;
  return lastTimestampMs === null || (gap > 0 && gap <= MAX_GAP_INTERVALS * intervalMs);
}

const FAILURES: readonly TrackerStartFailure[] = ['PERMISSION_DENIED', 'CAMERA_BUSY', 'NO_CAMERA', 'UNSUPPORTED', 'PLAYBACK_FAILED', 'MODEL_FAILED'];
const toFailure = (error: unknown): TrackerStartFailure => {
  const message = error instanceof Error ? error.message : '';
  return FAILURES.find((f) => f === message) ?? 'UNSUPPORTED';
};

const INITIAL_ATTEMPT = { slowDevice: false, intervalMs: 80, holdProgress: 0, reading: null } as const;

/** Tier chosen when an attempt starts: motion if calibrated, else static, else self-check. */
function initialSnapshot(sign: FslSignItem): PracticeSnapshot {
  const common = { signId: sign.id, cameraFailure: null, phase: 'IDLE', practiceHand: 'RIGHT', advice: null, detectedHand: null, handMismatch: false, failedMotionAttempts: 0, readyToMove: false, selfRating: null, completed: false, sourceSize: null, latestFrame: null, ...INITIAL_ATTEMPT } as const;
  switch (sign.scoringMode) {
    case 'SELF_CHECK_VIDEO':
      return { ...common, mode: 'SELF_CHECK', fallbackReason: 'NONE', camera: 'STOPPED', cameraEligible: false };
    case 'MOTION_SEQUENCE':
      return sign.targetMotion
        ? { ...common, mode: 'MOTION', fallbackReason: 'NONE', camera: 'NOTICE', cameraEligible: true }
        : { ...common, mode: 'STATIC_FALLBACK', fallbackReason: 'UNCALIBRATED_MOTION', camera: 'NOTICE', cameraEligible: true };
    case 'STATIC_POSE':
      return { ...common, mode: 'STATIC_FALLBACK', fallbackReason: 'NONE', camera: 'NOTICE', cameraEligible: true };
  }
}

export function createPracticeSessionService(
  catalog: CatalogQueryPort,
  createTracker: () => HandTrackerPort,
  /**
   * Composition-root tuning, e.g. a longer lock-in hold for the DEV alphabet run, `warmUp`: gets the real hand
   * tracker ready while a camera offer shows (prepareCamera), and `hand`: the learner's remembered signing hand, which
   * every attempt starts with (without it, the right hand).
   */
  options: { holdDurationMs?: number; warmUp?: () => void; hand?: HandPreferencePort } = {},
): PracticeSessionPort {
  const holdConfig: HoldConfig = { ...HOLD_CONFIG, holdDurationMs: options.holdDurationMs ?? HOLD_CONFIG.holdDurationMs };
  let sign: FslSignItem | undefined;
  let snapshot: PracticeSnapshot | undefined;
  let tracker: HandTrackerPort | null = null;
  // The running camera's size, kept while a self-check sign holds the camera unused (continueWith keepCamera).
  let liveSourceSize: PracticeSnapshot['sourceSize'] = null;
  let targetPose: NormalizedPose | null = null;
  let hold: HoldMachineState = INITIAL_HOLD_STATE;
  let motion: MotionMachineState = INITIAL_MOTION_STATE;
  let lastTimestampMs: number | null = null;
  let cadence: CadenceWatchdogState = INITIAL_CADENCE_WATCHDOG;
  // Reading any of these letters (readLetters) instead of checking the active sign; null otherwise.
  let reader: { letters: LetterTarget[]; state: LetterReaderState } | null = null;

  const current = (): PracticeSnapshot => {
    if (!snapshot) throw new Error('NO_ACTIVE_PRACTICE');
    return snapshot;
  };
  /** The sign of the active attempt; like current(), throws when nothing is open. */
  const activeSign = (): FslSignItem => {
    if (!sign) throw new Error('NO_ACTIVE_PRACTICE');
    return sign;
  };
  const update = (changes: Partial<PracticeSnapshot>) => (snapshot = { ...current(), ...changes });
  const preferredHand = (): HandednessMode => options.hand?.readHand() ?? 'RIGHT';

  /**
   * Quality, handedness and continuity shared by every tier. Only a READY frame of the selected hand is scoreable;
   * a timing discontinuity resets the unfinished hold or motion attempt, and the next sample starts at delta 0.
   */
  function observe(observed: PracticeObservation): PracticeSnapshot {
    // A two-hand sign scores the practice hand as usual and checks the other hand alongside it.
    const twoHand = !reader && sign?.otherHand ? sign.otherHand : null;
    const { o, other } = twoHand ? splitHands(observed) : { o: observed, other: null };
    const seenQuality = evaluateFrameQuality(o.luminance, o.frame);
    // A sign brought in toward the body needs its other hand only to start (it may hide behind the main hand after).
    const needsOther = !(current().mode === 'MOTION' && sign?.targetMotion && !otherHandNeeded(sign.targetMotion, motion));
    const quality = twoHand && needsOther ? requireBothHands(seenQuality, other !== null) : seenQuality;
    const frame = quality.code === 'INVALID_INPUT' ? null : o.frame; // malformed data never reaches the guide
    const handMismatch = frame !== null && o.handedness !== current().practiceHand;
    const live = quality.canScore && !handMismatch && frame && o.handedness ? measure(frame, o.handedness) : null;
    update({ advice: quality, latestFrame: frame, detectedHand: frame ? o.handedness : null, ...(twoHand && { latestOtherFrame: other?.frame ?? null }) });
    // undefined: a one-hand sign; null: the other hand is not in view (or the main hand is not scoreable).
    const placed = (keyframe: 'START' | 'END') => twoHand && live && other && safely(() => checkOtherHand(live, other, twoHand, keyframe)) === 'MATCH';
    const gate = !twoHand ? undefined : live && other ? { atStart: Boolean(placed('START')), atEnd: Boolean(placed('END')) } : null;
    const continuous = isContinuous(o, lastTimestampMs, cadence.intervalMs);
    // Every measured detection feeds the watchdog, even one too slow to score.
    if (isTime(o.inferenceMs)) cadence = advanceCadenceWatchdog(cadence, o.inferenceMs);
    update({ slowDevice: cadence.slowDevice, intervalMs: cadence.intervalMs });
    const deltaMs = continuous && lastTimestampMs !== null ? o.timestampMs - lastTimestampMs : 0;
    const motionMode = current().mode === 'MOTION';
    // Motion, and a held pose in progress, keep timing through a refused sample so their loss grace can apply; otherwise
    // (and for the letter reader) a refused sample restarts it, as does a timing discontinuity.
    const holding = !reader && !motionMode && hold.matchingMs > 0;
    lastTimestampMs = continuous && (live || motionMode || holding) ? o.timestampMs : null;

    if (reader) {
      const letters = reader.letters;
      const match = continuous && live ? safely(() => matchLetters(live.pose, letters)) : null;
      reader.state = advanceLetterReader(reader.state, match, deltaMs, o.timestampMs, holdConfig);
      const { hold: readHold, read } = reader.state;
      return update({ phase: readHold.phase, handMismatch, holdProgress: readHold.matchingMs / holdConfig.holdDurationMs, reading: { read } });
    }
    const targetMotion = sign?.targetMotion;
    if (motionMode && targetMotion) {
      // A compound sign holds each part like this screen's letters: as long, with the same jitter grace (the hold bar
      // shows the part's progress). Other motion signs keep their own loss grace.
      const motionConfig = targetMotion.parts ? { partHoldMs: holdConfig.holdDurationMs, lossGraceMs: holdConfig.graceDurationMs } : {};
      motion = continuous
        ? advanceMotionState(motion, live?.pose ?? null, live?.frame ?? null, live?.handedness ?? null, deltaMs, targetMotion, motionConfig, gate)
        : advanceMotionState(motion, null, null, null, DISCONTINUITY_MS, targetMotion, motionConfig);
      const parts = Boolean(targetMotion.parts);
      // Failed tries and a slow device never switch modes by themselves (user decision, Nov 22, 2026): the learner
      // chooses Static Pose Fallback, and the movement is still checked at the slower cadence.
      return update({
        phase: motion.phase,
        handMismatch,
        failedMotionAttempts: motion.failedAttempts,
        readyToMove: !parts && isReadyToMove(motion),
        completed: motion.phase === 'COMPLETED',
        ...(parts && { holdProgress: Math.min(1, motion.restMs / holdConfig.holdDurationMs) }),
      });
    }
    const target = targetPose;
    // A timing discontinuity or a scoring error starts the hold over (null). During a hold, a frame without a scoreable
    // hand is a miss: inside the jitter grace it only pauses the hold (no time is earned), past it the hold starts over.
    // Before, one dropped frame reset a 1.2 s or 2 s hold (user review after the HCI demo, Dec 3, 2026).
    const scored = !continuous ? null : live && target ? safely(() => scorePoseSimilarity(live.pose, target)) : holding ? NO_SCORE : null;
    // A two-hand held pose also needs the other hand in its end shape and place.
    const result = scored && gate !== undefined && !gate?.atEnd ? { ...scored, passes: false } : scored;
    hold = advanceHoldState(hold, result, deltaMs, holdConfig);
    return update({
      phase: hold.phase,
      handMismatch,
      completed: hold.phase === 'COMPLETED',
      holdProgress: hold.matchingMs / holdConfig.holdDurationMs,
    });
  }

  /**
   * Two-hand signs: the practice hand becomes the observation's hand (whatever order the tracker found them in) and the
   * hand with the other label is the other hand. With no practice hand in view the first hand stays (a hand mismatch).
   */
  function splitHands(observed: PracticeObservation): { o: PracticeObservation; other: SeenHand | null } {
    if (!observed.hands) return { o: observed, other: null };
    const { main, other } = pickHands(observed.hands, current().practiceHand);
    return main ? { o: { ...observed, frame: main.frame, handedness: main.handedness }, other } : { o: observed, other: null };
  }

  /** A scoreable live hand, or null if normalization fails (supplied to the tiers as no usable sample). */
  function measure(frame: RawLandmarkFrame, handedness: HandednessMode) {
    const pose = safely(() => normalizeLandmarks(frame, handedness));
    return pose ? { pose, frame, handedness } : null;
  }

  /** Tier 2: the camera keeps running; static timing starts fresh against targetPose. */
  function fallBackToStatic(fallbackReason: FallbackReason): PracticeSnapshot {
    hold = INITIAL_HOLD_STATE;
    lastTimestampMs = null;
    return update({ mode: 'STATIC_FALLBACK', fallbackReason, phase: hold.phase, completed: false, holdProgress: 0, readyToMove: false });
  }

  function disposeTracker() {
    tracker?.dispose();
    tracker = null;
  }

  /** Fresh hold, motion, timing baseline and watchdog window for a new attempt, hand, or sign. */
  function resetAttempt() {
    if (reader) reader.state = INITIAL_LETTER_READER;
    hold = INITIAL_HOLD_STATE;
    motion = INITIAL_MOTION_STATE;
    lastTimestampMs = null;
    cadence = INITIAL_CADENCE_WATCHDOG;
  }

  /** Camera stopped by an interruption: a completed result stays latched, anything unfinished starts over. */
  function pause(): PracticeSnapshot {
    if (current().completed) return update({ camera: 'STOPPED' });
    resetAttempt();
    const { practiceHand, sourceSize } = current();
    const reading = reader ? { read: null } : null; // reading carries on once the camera is enabled again
    return (snapshot = { ...initialSnapshot(activeSign()), camera: 'STOPPED', practiceHand, sourceSize, reading });
  }

  /** A new intended hand: the attempt starts over, and the next screens start with this hand too. */
  function setPracticeHand(practiceHand: HandednessMode): PracticeSnapshot {
    current(); // throws NO_ACTIVE_PRACTICE before anything changes
    options.hand?.writeHand(practiceHand);
    resetAttempt();
    const { slowDevice, intervalMs, holdProgress } = INITIAL_ATTEMPT;
    const reading = reader ? { read: null } : null;
    return update({ practiceHand, phase: 'IDLE', detectedHand: null, handMismatch: false, failedMotionAttempts: 0, readyToMove: false, completed: false, slowDevice, intervalMs, holdProgress, reading });
  }

  // The filtered catalog is the only lookup, so reviewed-only builds cannot reach prototypes.
  const findSign = (signId: string) => catalog.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === signId);

  /** Makes `next` the active sign: reference pose normalized once, with its own recorded handedness. */
  function select(next: FslSignItem | undefined) {
    reader = null;
    sign = next;
    tracker?.setMaxHands?.(next?.otherHand ? 2 : 1); // two hands cost ~1.5x per detection: only while needed
    targetPose = next?.targetPose ? normalizeLandmarks(next.targetPose.frame, next.targetPose.handedness) : null;
    resetAttempt();
  }

  return {
    open(signId) {
      select(findSign(signId));
      snapshot = sign && { ...initialSnapshot(sign), practiceHand: preferredHand() };
      return snapshot;
    },
    prepareCamera() {
      try {
        options.warmUp?.();
      } catch {
        // Only a head start: Enable camera loads and reports on its own.
      }
    },
    async enableCamera() {
      disposeTracker();
      const before = update({ camera: 'STARTING', cameraFailure: null });
      let mine: HandTrackerPort | null = null;
      let sourceSize: PracticeSnapshot['sourceSize'];
      try {
        mine = tracker = createTracker();
        sourceSize = await mine.start();
      } catch (error) {
        if (tracker !== mine) {
          mine?.dispose();
          return snapshot ?? before;
        }
        disposeTracker();
        return update({ camera: 'FAILED', cameraFailure: toFailure(error) });
      }
      // Closed, switched to self-check, or restarted while starting: this tracker must not attach.
      if (tracker !== mine) {
        mine.dispose();
        return snapshot ?? before;
      }
      liveSourceSize = sourceSize;
      mine.setMaxHands?.(sign?.otherHand ? 2 : 1);
      return update({ camera: 'RUNNING', cameraFailure: null, sourceSize });
    },
    sampleFrame(nowMs) {
      let observation: PracticeObservation | null;
      try {
        observation = tracker?.sampleFrame(nowMs, cadence.intervalMs) ?? null;
      } catch (error) {
        disposeTracker();
        if (error instanceof Error && error.message === 'TRACK_ENDED') return pause();
        return update({ camera: 'FAILED', cameraFailure: 'MODEL_FAILED' });
      }
      return observation ? observe(observation) : current();
    },
    setPracticeHand,
    preferredHand,
    preferHand(hand) {
      if (snapshot) setPracticeHand(hand);
      else options.hand?.writeHand(hand);
    },
    useStaticFallback() {
      if (current().mode !== 'MOTION') throw new Error('NOT_IN_MOTION');
      return fallBackToStatic('MANUAL_TOGGLE');
    },
    switchToSelfCheck() {
      disposeTracker();
      return update({ mode: 'SELF_CHECK', camera: 'STOPPED', selfRating: null, completed: false });
    },
    rateSelfCheck(rating) {
      if (current().mode !== 'SELF_CHECK') throw new Error('NOT_IN_SELF_CHECK');
      return update({ selfRating: rating, completed: true });
    },
    retry() {
      // A self-check attempt stays camera-free; any other attempt restarts at its initial tier.
      const { mode, camera, practiceHand } = current();
      if (mode === 'SELF_CHECK') return update({ selfRating: null, completed: false });
      reader = null; // a retry checks the open sign again
      resetAttempt();
      return (snapshot = { ...initialSnapshot(activeSign()), camera, practiceHand });
    },
    interrupt() {
      if (!tracker) return current(); // nothing running or starting: notice and self-check are unaffected
      disposeTracker();
      return pause();
    },
    continueWith(signId, options = {}) {
      const next = findSign(signId);
      if (!next) return undefined;
      const { camera, cameraFailure, sourceSize, practiceHand } = current();
      select(next);
      const fresh = initialSnapshot(next);
      if (!fresh.cameraEligible) {
        if (!options.keepCamera) disposeTracker(); // a camera-free sign stops the camera unless a lesson keeps it
        return (snapshot = fresh);
      }
      // Back from a self-check sign that kept the camera: it is still running.
      if (tracker && camera !== 'RUNNING' && camera !== 'STARTING') {
        return (snapshot = { ...fresh, camera: 'RUNNING', cameraFailure: null, sourceSize: liveSourceSize, practiceHand });
      }
      return (snapshot = { ...fresh, camera, cameraFailure, sourceSize, practiceHand });
    },
    readLetters(signIds) {
      const letters = signIds.flatMap((id) => {
        const target = findSign(id)?.targetPose;
        return target ? [{ id, pose: normalizeLandmarks(target.frame, target.handedness) }] : [];
      });
      current(); // throws NO_ACTIVE_PRACTICE before anything changes
      reader = { letters, state: INITIAL_LETTER_READER };
      resetAttempt();
      return update({ phase: 'IDLE', completed: false, handMismatch: false, holdProgress: 0, reading: { read: null } });
    },
    continueReading() {
      if (!reader) throw new Error('NOT_READING');
      reader.state = continueLetterReader(reader.state);
      return update({ phase: 'IDLE', holdProgress: 0, reading: { read: null } });
    },
    close() {
      disposeTracker();
      sign = undefined;
      snapshot = undefined;
    },
  };
}
