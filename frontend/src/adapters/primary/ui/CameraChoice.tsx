import { useCallback, useState } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import { PrivacyNotice } from './PrivacyNotice';
import { CameraHelp, cameraAdvice } from './CameraHelp';

/**
 * The camera offered once at the start of a lesson or review (user request, Nov 23): started only by an explicit
 * click, opened on one camera-scorable sign (`warmSign`) and carried on by LessonCamera (`alreadyOpen`). A camera
 * that cannot start leaves the activity camera-free with a note. "Without the camera" is the caller's visit memory.
 */
export function useCameraChoice(
  practice: PracticeSessionPort,
  warmSign: FslSignItem | undefined,
  onCameraOffChange: (off: boolean) => void,
  focusAfter: () => void,
) {
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [note, setNote] = useState('');
  const start = async () => {
    if (!warmSign) return;
    setStarting(true);
    setNote('');
    practice.open(warmSign.id);
    const next = await practice.enableCamera();
    setStarting(false);
    const ok = next.camera === 'RUNNING';
    setStarted(ok);
    setNote(ok ? '' : cameraAdvice(next.cameraFailure, 'carry on without it'));
    onCameraOffChange(!ok);
    focusAfter();
  };
  const continueWithout = () => {
    onCameraOffChange(true);
    focusAfter();
  };
  // Once running (from the start panel or a step's Enable camera), the activity counts the camera as on.
  const onRunningChange = useCallback((now: boolean) => {
    setRunning(now);
    if (now) setStarted(true);
  }, []);
  return { started, on: started || running, starting, note, start, continueWithout, onRunningChange, prepare: practice.prepareCamera };
}

export interface CameraChoicePanelProps {
  /** "lesson" or "review": names the panel and its question. */
  activity: string;
  off: boolean;
  starting: boolean;
  note: string;
  onStart: () => void;
  onContinueWithout: () => void;
  /** Gets the hand tracker ready while the offer and its privacy notice show. */
  onShow?: () => void;
}

/** Asks once (with the privacy notice); once declined, a short line keeps the way back. */
export function CameraChoicePanel({ activity, off, starting, note, onStart, onContinueWithout, onShow }: CameraChoicePanelProps) {
  return (
    <section aria-label={`Camera for this ${activity}`} className="panel">
      {off ? (
        <>
          {note && <p>{note}</p>}
          {note && <CameraHelp open />}
          <p>
            Camera off for this visit. Signing steps are picture picks.{' '}
            <button type="button" className="primary" onClick={onStart} disabled={starting}>
              {starting ? 'Starting camera…' : 'Turn the camera on'}
            </button>
          </p>
        </>
      ) : (
        <>
          <p>
            <strong>Use the camera in this {activity}?</strong> It checks your signing as you go. Without it, signing
            steps become picture picks; you can turn it on later.
          </p>
          <PrivacyNotice onShow={onShow} />
          <button type="button" className="primary" onClick={onStart} disabled={starting}>
            {starting ? 'Starting camera…' : 'Use the camera'}
          </button>{' '}
          <button type="button" onClick={onContinueWithout}>
            Continue without the camera
          </button>
        </>
      )}
    </section>
  );
}
