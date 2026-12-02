import type { CatalogRepositoryPort } from '../../../ports/outbound/catalogRepositoryPort';

type RawSign = Record<string, unknown> & { id: string; scoringMode?: string; targetPose?: RawPose };
type RawPose = { handedness: string; frame: { width: number; height: number; landmarks: { x: number; y: number; z: number }[] } };
type RawCatalog = { modules: { signs: RawSign[] }[] };

/** Two-hand signs still waiting for their team captures (they stay self-check videos until then). */
export const TWO_HAND_RECORDING_SIGNS = ['thank-you'];
/** The flat open hand that stands in for the poses while recording. */
const STAND_IN_POSE_SIGN = 'alphabet-b';

const mirror = (pose: RawPose): RawPose => ({
  handedness: pose.handedness === 'RIGHT' ? 'LEFT' : 'RIGHT',
  frame: { ...pose.frame, landmarks: pose.frame.landmarks.map((p) => ({ ...p, x: 1 - p.x })) },
});

/**
 * DEV recorder only (?devRecord=1): opens each self-check two-hand sign with the camera, looking for both hands, so its
 * team captures can be recorded. The poses and places are stand-ins (Letter B's flat hand, any place): the check itself
 * is meaningless and only the recorder's both-hands export matters. Never used outside the DEV recorder.
 */
export function withTwoHandRecordingStandIns(repository: CatalogRepositoryPort): CatalogRepositoryPort {
  return {
    readRawCatalog: () => {
      const raw = repository.readRawCatalog() as RawCatalog;
      const pose = raw.modules.flatMap((m) => m.signs).find((s) => s.id === STAND_IN_POSE_SIGN)?.targetPose;
      if (!pose) return raw;
      const other = mirror(pose);
      const standIn = (sign: RawSign): RawSign =>
        TWO_HAND_RECORDING_SIGNS.includes(sign.id) && sign.scoringMode === 'SELF_CHECK_VIDEO'
          ? {
              ...sign,
              scoringMode: 'STATIC_POSE',
              targetPose: pose,
              otherHand: {
                startPose: other,
                endPose: other,
                startOffset: { dx: 0, dy: 0 },
                endOffset: { dx: 0, dy: 0 },
                offsetTolerancePalmUnits: 1,
              },
            }
          : sign;
      return { ...raw, modules: raw.modules.map((m) => ({ ...m, signs: m.signs.map(standIn) })) };
    },
  };
}
