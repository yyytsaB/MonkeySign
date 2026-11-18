import type { FslSignItem } from '../../domain/content/catalog.types';
import { evaluateFrameQuality } from '../../domain/pose/environmentCheck';
import { advanceMotionState, INITIAL_MOTION_STATE, type MotionMachineState } from '../../domain/pose/motionScorer';
import { advanceHoldState, INITIAL_HOLD_STATE, type HoldConfig, type HoldMachineState } from '../../domain/pose/poseHoldMachine';
import { normalizeLandmarks, scorePoseSimilarity, type NormalizedPose } from '../../domain/pose/poseMath';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { FallbackReason, PracticeSessionPort, PracticeSnapshot } from '../../ports/inbound/practiceSessionPort';
import type { HandTrackerPort, PracticeObservation } from '../../ports/outbound/handTrackerPort';

/** Approved F2 hold defaults. */
const HOLD_CONFIG: HoldConfig = { passThreshold: 0.85, minimumFingerAgreement: 0.75, holdDurationMs: 400, graceDurationMs: 150 };

/** Tier chosen when an attempt starts: motion if calibrated, else static, else self-check. */
function initialSnapshot(sign: FslSignItem): PracticeSnapshot {
  const common = { signId: sign.id, phase: 'IDLE', practiceHand: 'RIGHT', handMismatch: false, failedMotionAttempts: 0, selfRating: null, completed: false, latestFrame: null } as const;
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
): PracticeSessionPort {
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
    update({ latestFrame: o.frame });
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
    hold = advanceHoldState(hold, result, deltaMs, HOLD_CONFIG);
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

  return {
    open(signId) {
      // The filtered catalog is the only lookup, so reviewed-only builds cannot reach prototypes.
      sign = catalog.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === signId);
      // Reference poses are normalized once, with their own recorded handedness.
      targetPose = sign?.targetPose ? normalizeLandmarks(sign.targetPose.frame, sign.targetPose.handedness) : null;
      resetAttempt();
      snapshot = sign && initialSnapshot(sign);
      return snapshot;
    },
    async enableCamera() {
      try {
        tracker = createTracker();
        await tracker.start();
        return update({ camera: 'RUNNING' });
      } catch {
        disposeTracker();
        return update({ camera: 'FAILED' });
      }
    },
    sampleFrame(nowMs) {
      const observation = tracker?.sampleFrame(nowMs) ?? null;
      return observation ? observe(observation) : current();
    },
    setPracticeHand(practiceHand) {
      resetAttempt();
      return update({ practiceHand, phase: 'IDLE', handMismatch: false, failedMotionAttempts: 0, completed: false });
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
    close() {
      disposeTracker();
      sign = undefined;
      snapshot = undefined;
    },
  };
}
