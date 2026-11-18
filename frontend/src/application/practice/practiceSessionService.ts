import type { FslSignItem } from '../../domain/content/catalog.types';
import { evaluateFrameQuality } from '../../domain/pose/environmentCheck';
import { advanceHoldState, INITIAL_HOLD_STATE, type HoldConfig, type HoldMachineState } from '../../domain/pose/poseHoldMachine';
import { normalizeLandmarks, scorePoseSimilarity, type NormalizedPose } from '../../domain/pose/poseMath';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { PracticeSessionPort, PracticeSnapshot } from '../../ports/inbound/practiceSessionPort';
import type { HandTrackerPort, PracticeObservation } from '../../ports/outbound/handTrackerPort';

/** Approved F2 hold defaults. */
const HOLD_CONFIG: HoldConfig = { passThreshold: 0.85, minimumFingerAgreement: 0.75, holdDurationMs: 400, graceDurationMs: 150 };

/** Tier chosen when an attempt starts: motion if calibrated, else static, else self-check. */
function initialSnapshot(sign: FslSignItem): PracticeSnapshot {
  const common = { signId: sign.id, phase: 'IDLE', practiceHand: 'RIGHT', handMismatch: false, selfRating: null, completed: false } as const;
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
  let lastTimestampMs: number | null = null;

  const current = (): PracticeSnapshot => {
    if (!snapshot) throw new Error('NO_ACTIVE_PRACTICE');
    return snapshot;
  };
  const update = (changes: Partial<PracticeSnapshot>) => (snapshot = { ...current(), ...changes });

  /** Static tiers: a READY frame of the selected hand is scored against targetPose, anything else is null. */
  function scoreStatic(o: PracticeObservation): PracticeSnapshot {
    const quality = evaluateFrameQuality(o.luminance, o.frame);
    const handMismatch = o.frame !== null && o.handedness !== current().practiceHand;
    const result =
      quality.canScore && !handMismatch && o.frame && o.handedness && targetPose
        ? scorePoseSimilarity(normalizeLandmarks(o.frame, o.handedness), targetPose)
        : null;
    const deltaMs = lastTimestampMs === null ? 0 : o.timestampMs - lastTimestampMs;
    lastTimestampMs = o.timestampMs;
    hold = advanceHoldState(hold, result, deltaMs, HOLD_CONFIG);
    return update({ phase: hold.phase, handMismatch, completed: hold.phase === 'COMPLETED' });
  }

  return {
    open(signId) {
      // The filtered catalog is the only lookup, so reviewed-only builds cannot reach prototypes.
      sign = catalog.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === signId);
      // Reference poses are normalized once, with their own recorded handedness.
      targetPose = sign?.targetPose ? normalizeLandmarks(sign.targetPose.frame, sign.targetPose.handedness) : null;
      hold = INITIAL_HOLD_STATE;
      lastTimestampMs = null;
      snapshot = sign && initialSnapshot(sign);
      return snapshot;
    },
    async enableCamera() {
      tracker = createTracker();
      await tracker.start();
      return update({ camera: 'RUNNING' });
    },
    sampleFrame(nowMs) {
      const observation = tracker?.sampleFrame(nowMs) ?? null;
      return observation ? scoreStatic(observation) : current();
    },
    setPracticeHand(practiceHand) {
      hold = INITIAL_HOLD_STATE;
      lastTimestampMs = null;
      return update({ practiceHand, phase: hold.phase, handMismatch: false, completed: false });
    },
    switchToSelfCheck: () => update({ mode: 'SELF_CHECK', camera: 'STOPPED', selfRating: null, completed: false }),
    rateSelfCheck(rating) {
      if (current().mode !== 'SELF_CHECK') throw new Error('NOT_IN_SELF_CHECK');
      return update({ selfRating: rating, completed: true });
    },
    retry() {
      // A self-check attempt stays camera-free; any other attempt restarts at its initial tier.
      if (current().mode === 'SELF_CHECK') return update({ selfRating: null, completed: false });
      return (snapshot = initialSnapshot(sign as FslSignItem));
    },
    close() {
      sign = undefined;
      snapshot = undefined;
    },
  };
}
