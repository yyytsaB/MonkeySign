import { useEffect, useRef, useState } from 'react';
import type { FslSignItem, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import type { PracticeSnapshot } from '../../../ports/inbound/practiceSessionPort';
import type { PoseExporterPort } from '../../../ports/outbound/poseExporterPort';
import { FilePoseCapture, type StillFrameDetector } from './FilePoseCapture';

/** DEV-only recorder wiring, supplied by the composition root only with ?devRecord=1. */
export interface DevRecorder {
  exporter: PoseExporterPort;
  /** False while an injected test fixture (not a real camera) supplies observations. */
  isRealCamera: () => boolean;
  /** Still image / paused video frame detection for file captures. */
  fileDetector: StillFrameDetector;
}

export interface PoseRecorderProps {
  recorder: DevRecorder;
  sign: FslSignItem;
  /** Shown snapshot: drives the enabled state. */
  snapshot: PracticeSnapshot | undefined;
  /** Newest snapshot from the camera loop: the sample actually exported. */
  latest: () => PracticeSnapshot | undefined;
}

/** Seconds the timed download waits, so both hands can be in place (nobody free to click). */
export const RECORD_DELAY_S = 3;

/** A real camera sample of the selected hand (and, for a two-hand sign, the other hand) that passed the frame-quality check. */
export const canExport = (s: PracticeSnapshot | undefined, recorder: DevRecorder, sign?: FslSignItem): s is PracticeSnapshot =>
  !!s &&
  (!sign?.otherHand || !!s.latestOtherFrame) &&
  s.camera === 'RUNNING' &&
  s.mode !== 'SELF_CHECK' &&
  s.advice?.code === 'READY' &&
  s.latestFrame !== null &&
  s.detectedHand === s.practiceHand &&
  recorder.isRealCamera();

export function PoseRecorder({ recorder, sign, snapshot, latest }: PoseRecorderProps) {
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [capturedBy, setCapturedBy] = useState('');
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setSecondsLeft(null);
  };
  useEffect(() => () => recorder.exporter.dispose(), [recorder]);
  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);

  const toFrame = (f: RawLandmarkFrame): RawLandmarkFrame => ({
    width: f.width,
    height: f.height,
    landmarks: f.landmarks.map(({ x, y, z }) => ({ x, y, z })),
  });

  /** Downloads the newest sample; false when it was not exportable. */
  const download = () => {
    const s = latest();
    if (!canExport(s, recorder, sign) || !s.latestFrame || !s.detectedHand) return false;
    const other = sign.otherHand && s.latestOtherFrame;
    recorder.exporter.exportCapture({
      schemaVersion: 1,
      signId: sign.id,
      coordinateSpace: 'MEDIAPIPE_IMAGE_NORMALIZED',
      frame: toFrame(s.latestFrame),
      handedness: s.detectedHand,
      ...(other && { otherHand: { frame: toFrame(other), handedness: s.detectedHand === 'RIGHT' ? 'LEFT' : 'RIGHT' } }),
      provenance: { sourceTitle, sourceUrl, capturedBy, reviewedBy: null, reviewedOn: null },
    });
    return true;
  };

  const downloadLater = () => {
    setNotice('');
    let left = RECORD_DELAY_S;
    setSecondsLeft(left);
    timer.current = setInterval(() => {
      left -= 1;
      if (left > 0) return setSecondsLeft(left);
      stopTimer();
      setNotice(download() ? 'Downloaded.' : sign.otherHand ? 'Not saved: both hands were not ready. Try again.' : 'Not saved: the hand was not ready. Try again.');
    }, 1000);
  };

  return (
    <section aria-labelledby="pose-recorder-heading">
      <h3 id="pose-recorder-heading">Development pose recorder</h3>
      <p>Unreviewed capture candidate — do not use as a teaching reference</p>
      <p>
        This development tool is the one deliberate exception to the no-saving rule: it downloads hand landmark
        numbers only (no images or video) to this computer. Nothing is uploaded or saved in the app.
      </p>
      <p>
        <label>
          Source title <input value={sourceTitle} onChange={(e) => setSourceTitle(e.target.value)} />
        </label>
      </p>
      <p>
        <label>
          Source URL <input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
        </label>
      </p>
      <p>
        <label>
          Captured by (team role or alias) <input value={capturedBy} onChange={(e) => setCapturedBy(e.target.value)} />
        </label>
      </p>
      {sign.otherHand && <p>Two-hand sign: each download saves both hands.</p>}
      <button type="button" disabled={!canExport(snapshot, recorder, sign)} onClick={() => void download()}>
        Download reference pose JSON
      </button>
      <button type="button" disabled={secondsLeft !== null} onClick={downloadLater}>
        {secondsLeft === null ? `Download in ${RECORD_DELAY_S} seconds` : `Downloading in ${secondsLeft}…`}
      </button>
      <p role="status">{notice}</p>
      <FilePoseCapture
        detector={recorder.fileDetector}
        exporter={recorder.exporter}
        sign={sign}
        sourceTitle={sourceTitle}
        sourceUrl={sourceUrl}
        capturedBy={capturedBy}
      />
    </section>
  );
}
