import type { FslSignItem } from '../../domain/content/catalog.types';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { PracticeSessionPort, PracticeSnapshot } from '../../ports/inbound/practiceSessionPort';

/** Tier chosen when an attempt starts: motion if calibrated, else static, else self-check. */
function initialSnapshot(sign: FslSignItem): PracticeSnapshot {
  const common = { signId: sign.id, selfRating: null, completed: false };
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

export function createPracticeSessionService(catalog: CatalogQueryPort): PracticeSessionPort {
  let sign: FslSignItem | undefined;
  let snapshot: PracticeSnapshot | undefined;

  const current = (): PracticeSnapshot => {
    if (!snapshot) throw new Error('NO_ACTIVE_PRACTICE');
    return snapshot;
  };
  const update = (changes: Partial<PracticeSnapshot>) => (snapshot = { ...current(), ...changes });

  return {
    open(signId) {
      // The filtered catalog is the only lookup, so reviewed-only builds cannot reach prototypes.
      sign = catalog.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === signId);
      snapshot = sign && initialSnapshot(sign);
      return snapshot;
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
