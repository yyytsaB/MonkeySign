import { useEffect, useState } from 'react';
import type { FslSignItem } from '../../../domain/content/catalog.types';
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

/** A real camera sample of the selected hand that passed the frame-quality check. */
export const canExport = (s: PracticeSnapshot | undefined, recorder: DevRecorder): s is PracticeSnapshot =>
  !!s &&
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
  useEffect(() => () => recorder.exporter.dispose(), [recorder]);

  const download = () => {
    const s = latest();
    if (!canExport(s, recorder) || !s.latestFrame || !s.detectedHand) return;
    recorder.exporter.exportCapture({
      schemaVersion: 1,
      signId: sign.id,
      coordinateSpace: 'MEDIAPIPE_IMAGE_NORMALIZED',
      frame: {
        width: s.latestFrame.width,
        height: s.latestFrame.height,
        landmarks: s.latestFrame.landmarks.map(({ x, y, z }) => ({ x, y, z })),
      },
      handedness: s.detectedHand,
      provenance: { sourceTitle, sourceUrl, capturedBy, reviewedBy: null, reviewedOn: null },
    });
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
      <button type="button" disabled={!canExport(snapshot, recorder)} onClick={download}>
        Download reference pose JSON
      </button>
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
