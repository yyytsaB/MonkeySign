import type { FslSignItem } from '../../domain/content/catalog.types';
import { evaluateFrameQuality } from '../../domain/pose/environmentCheck';
import { advanceMotionState, INITIAL_MOTION_STATE, type MotionMachineState } from '../../domain/pose/motionScorer';
import { advanceHoldState, INITIAL_HOLD_STATE, type HoldConfig, type HoldMachineState } from '../../domain/pose/poseHoldMachine';
import { normalizeLandmarks, scorePoseSimilarity, type NormalizedPose } from '../../domain/pose/poseMath';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { FallbackReason, PracticeSessionPort, PracticeSnapshot } from '../../ports/inbound/practiceSessionPort';
import type { HandTrackerPort, PracticeObservation, TrackerStartFailure } from '../../ports/outbound/handTrackerPort';

/** Approved F2 hold defaults. */
const HOLD_CONFIG: HoldConfig = { passThreshold: 0.85, minimumFingerAgreement: 0.75, holdDurationMs: 400, graceDurationMs: 150 };

const FAILURES: readonly TrackerStartFailure[] = ['PERMISSION_DENIED', 'NO_CAMERA', 'UNSUPPORTED', 'PLAYBACK_FAILED', 'MODEL_FAILED'];
const toFailure = (error: unknown): TrackerStartFailure => {
  const message = error instanceof Error ? error.message : '';
  return FAILURES.find((f) => f === message) ?? 'UNSUPPORTED';
};

/** Tier chosen when an attempt starts: motion if calibrated, else static, else self-check. */
function initialSnapshot(sign: FslSignItem): PracticeSnapshot {
  const common = { signId: sign.id, cameraFailure: null, phase: 'IDLE', practiceHand: 'RIGHT', advice: null, detectedHand: null, handMismatch: false, failedMotionAttempts: 0, selfRating: null, completed: false, sourceSize: null, latestFrame: null } as const;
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
  /** Composition-root tuning, e.g. a longer lock-in hold for the DEV alphabet run. */
  options: { holdDurationMs?: number } = {},
): PracticeSessionPort {
  const holdConfig: HoldConfig = { ...HOLD_CONFIG, holdDurationMs: options.holdDurationMs ?? HOLD_CONFIG.holdDurationMs };
  let sign: FslSignItem | undefined;
  let snapshot: PracticeSnapshot | undefined;
  let tracker: HandTrackerPort | null = null;
  let targetPose: NormalizedPose | null = null;
  let hold: HoldMachineState = INITIAL_HOLD_STATE;
  let motion: MotionMachineState = INITIAL_MOTION_STATE;
  let lastTimestampMs: number | null = null;

  const current = (): PracticeSnapshot => {
    if (!snapshot) throw new Error('NO_ACTIVE_PRACTICE');
    return snapshot;
  };
  const update = (changes: Partial<PracticeSnapshot>) => (snapshot = { ...current(), ...changes });

  /** Quality, handedness and timing shared by every tier; only a READY frame of the selected hand is scoreable. */
  function observe(o: PracticeObservation): PracticeSnapshot {
    const quality = evaluateFrameQuality(o.luminance, o.frame);
    const handMismatch = o.frame !== null && o.handedness !== current().practiceHand;
    const live =
      quality.canScore && !handMismatch && o.frame && o.handedness
        ? { pose: normalizeLandmarks(o.frame, o.handedness), frame: o.frame, handedness: o.handedness }
        : null;
    update({ advice: quality, latestFrame: o.frame, detectedHand: o.frame ? o.handedness : null });
    const deltaMs = lastTimestampMs === null ? 0 : o.timestampMs - lastTimestampMs;
    lastTimestampMs = o.timestampMs;

    const targetMotion = sign?.targetMotion;
    if (current().mode === 'MOTION' && targetMotion) {
      motion = advanceMotionState(motion, live?.pose ?? null, live?.frame ?? null, live?.handedness ?? null, deltaMs, targetMotion);
      if (motion.fallbackToStatic) {
        update({ failedMotionAttempts: motion.failedAttempts });
        return fallBackToStatic('THREE_STRIKES');
      }
      return update({
        phase: motion.phase,
        handMismatch,
        failedMotionAttempts: motion.failedAttempts,
        completed: motion.phase === 'COMPLETED',
      });
    }
    const result = live && targetPose ? scorePoseSimilarity(live.pose, targetPose) : null;
    hold = advanceHoldState(hold, result, deltaMs, holdConfig);
    return update({ phase: hold.phase, handMismatch, completed: hold.phase === 'COMPLETED' });
  }

  /** Tier 2: the camera keeps running; static timing starts fresh against targetPose. */
  function fallBackToStatic(fallbackReason: FallbackReason): PracticeSnapshot {
    hold = INITIAL_HOLD_STATE;
    lastTimestampMs = null;
    return update({ mode: 'STATIC_FALLBACK', fallbackReason, phase: hold.phase, completed: false });
  }

  function disposeTracker() {
    tracker?.dispose();
    tracker = null;
  }

  /** Fresh hold, motion and timing baseline for a new attempt, hand, or tier. */
  function resetAttempt() {
    hold = INITIAL_HOLD_STATE;
    motion = INITIAL_MOTION_STATE;
    lastTimestampMs = null;
  }

  // The filtered catalog is the only lookup, so reviewed-only builds cannot reach prototypes.
  const findSign = (signId: string) => catalog.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === signId);

  /** Makes `next` the active sign: reference pose normalized once, with its own recorded handedness. */
  function select(next: FslSignItem | undefined) {
    sign = next;
    targetPose = next?.targetPose ? normalizeLandmarks(next.targetPose.frame, next.targetPose.handedness) : null;
    resetAttempt();
  }

  return {
    open(signId) {
      select(findSign(signId));
      snapshot = sign && initialSnapshot(sign);
      return snapshot;
    },
    async enableCamera() {
      disposeTracker();
      const before = current();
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
      return update({ camera: 'RUNNING', cameraFailure: null, sourceSize });
    },
    sampleFrame(nowMs) {
      let observation: PracticeObservation | null;
      try {
        observation = tracker?.sampleFrame(nowMs) ?? null;
      } catch {
        disposeTracker();
        return update({ camera: 'FAILED', cameraFailure: 'MODEL_FAILED' });
      }
      return observation ? observe(observation) : current();
    },
    setPracticeHand(practiceHand) {
      resetAttempt();
      return update({ practiceHand, phase: 'IDLE', detectedHand: null, handMismatch: false, failedMotionAttempts: 0, completed: false });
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
      resetAttempt();
      return (snapshot = { ...initialSnapshot(sign as FslSignItem), camera, practiceHand });
    },
    continueWith(signId) {
      const next = findSign(signId);
      if (!next) return undefined;
      const { camera, cameraFailure, sourceSize, practiceHand } = current();
      select(next);
      const fresh = initialSnapshot(next);
      if (!fresh.cameraEligible) {
        disposeTracker(); // a camera-free sign never keeps the camera
        return (snapshot = fresh);
      }
      return (snapshot = { ...fresh, camera, cameraFailure, sourceSize, practiceHand });
    },
    close() {
      disposeTracker();
      sign = undefined;
      snapshot = undefined;
    },
  };
}
