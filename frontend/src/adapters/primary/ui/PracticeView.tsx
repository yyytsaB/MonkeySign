import { useEffect, useRef, useState } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { PracticeSessionPort, PracticeSnapshot, SelfRating } from '../../../ports/inbound/practiceSessionPort';
import { SignCard } from './SignReference';

export interface PracticeViewProps {
  practice: PracticeSessionPort;
  /** Undefined when the requested sign is unknown or filtered out. */
  sign: FslSignItem | undefined;
  onBack: () => void;
}

const NOTICE_EN =
  'Camera runs only in this browser. No camera video or images are recorded, saved, or uploaded. If you are under 18, ask a parent, guardian, or teacher before enabling the camera, or choose Camera-Free Self-Check Mode. No name, age, email, or account is needed.';
const NOTICE_FIL =
  'Sa browser na ito lamang pinoproseso ang kamera. Walang video o larawan mula sa kamera ang nire-record, sine-save, o ina-upload. Kung wala ka pang 18 taong gulang, magpaalam muna sa magulang, tagapag-alaga, o guro bago buksan ang kamera, o piliin ang Camera-Free Self-Check Mode. Hindi kailangan ang pangalan, edad, email, o account.';
const NON_MANUAL_NOTE =
  'This sign relies on facial expressions and other non-manual grammar, which are not automatically scored. Compare yourself with the captioned reference instead.';
const SELF_CHECK_DONE = 'Self-check attempt complete — self-reported';

export default function PracticeView({ practice, sign, onBack }: PracticeViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | undefined>();

  // One attempt per mounted sign; closing on unmount also survives StrictMode's double mount.
  useEffect(() => {
    setSnapshot(sign && practice.open(sign.id));
    return () => practice.close();
  }, [practice, sign]);

  useEffect(() => heading.current?.focus(), []);

  const switchToSelfCheck = () => setSnapshot(practice.switchToSelfCheck());
  const rate = (rating: SelfRating) => setSnapshot(practice.rateSelfCheck(rating));
  const retry = () => setSnapshot(practice.retry());

  if (!sign) {
    return (
      <section aria-labelledby="practice-heading">
        <h2 id="practice-heading" ref={heading} tabIndex={-1}>
          Practice unavailable
        </h2>
        <p>This sign is not available for practice.</p>
        <button type="button" onClick={onBack}>
          Back to references
        </button>
      </section>
    );
  }

  const selfCheck = snapshot?.mode === 'SELF_CHECK';
  return (
    <section aria-labelledby="practice-heading">
      <h2 id="practice-heading" ref={heading} tabIndex={-1}>
        Practice {sign.englishMeaning}
      </h2>
      <button type="button" onClick={onBack}>
        Back to references
      </button>

      {snapshot && !selfCheck && (
        <>
          <h3>Minor &amp; Guardian Privacy Notice</h3>
          <p>{NOTICE_EN}</p>
          <p lang="fil">{NOTICE_FIL}</p>
          <button type="button" onClick={switchToSelfCheck}>
            Switch to Self-Check Mode (No Camera)
          </button>
        </>
      )}

      {snapshot && selfCheck && (
        <>
          <h3>Camera-Free Self-Check Mode</h3>
          {!snapshot.cameraEligible && <p>{NON_MANUAL_NOTE}</p>}
          <p>Watch the captioned reference below, practice the sign, then rate your attempt.</p>
          {snapshot.completed ? (
            <button type="button" onClick={retry}>
              Retry
            </button>
          ) : (
            <>
              <button type="button" onClick={() => rate('PRACTICED')}>
                I practiced this reference
              </button>{' '}
              <button type="button" onClick={() => rate('NEEDS_PRACTICE')}>
                I need more practice
              </button>
            </>
          )}
        </>
      )}
      <p role="status">{snapshot?.completed ? SELF_CHECK_DONE : ''}</p>

      <SignCard sign={sign} />
    </section>
  );
}
