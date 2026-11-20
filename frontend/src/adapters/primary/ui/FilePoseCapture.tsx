import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { FslSignItem, HandednessMode, RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { evaluateFrameQuality, type EnvironmentStatus, type FrameLuminance } from '../../../domain/pose/environmentCheck';
import type { PoseExporterPort } from '../../../ports/outbound/poseExporterPort';
import { sourceHand, titleAtMediaTime, unmirrorFrame } from './fileCaptureFrame';

/** DEV-only still-frame hand detection, injected by the composition root (no port: it carries media elements). */
export interface StillFrameDetector {
  detect(media: HTMLImageElement | HTMLVideoElement): Promise<{
    frame: RawLandmarkFrame | null;
    detectedHand: HandednessMode | null;
    luminance: FrameLuminance;
  }>;
  dispose(): void;
}

export interface FilePoseCaptureProps {
  detector: StillFrameDetector;
  exporter: PoseExporterPort;
  sign: FslSignItem;
  sourceTitle: string;
  sourceUrl: string;
  capturedBy: string;
}

interface ChosenMedia {
  kind: 'image' | 'video';
  url: string;
}
interface FileDetection {
  frame: RawLandmarkFrame | null;
  detectedHand: HandednessMode | null;
  quality: EnvironmentStatus;
  mediaTimeS: number | null;
}

const handLabel = (hand: HandednessMode | null) => (hand === 'RIGHT' ? 'Right hand' : hand === 'LEFT' ? 'Left hand' : 'none');

/**
 * Derives an unreviewed candidate from a real signer's image or paused video frame.
 * The file never leaves this page: only landmark numbers are downloaded, and its object URL is revoked.
 */
export function FilePoseCapture({ detector, exporter, sign, sourceTitle, sourceUrl, capturedBy }: FilePoseCaptureProps) {
  const [media, setMedia] = useState<ChosenMedia | null>(null);
  const [detection, setDetection] = useState<FileDetection | null>(null);
  const [notice, setNotice] = useState('');
  const [mediaTimeS, setMediaTimeS] = useState(0);
  const [paused, setPaused] = useState(true);
  const [mirrored, setMirrored] = useState<boolean | null>(null);
  const [declaredHand, setDeclaredHand] = useState<HandednessMode | null>(null);
  const attempt = useRef(0);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => () => detector.dispose(), [detector]);
  useEffect(() => () => void (media && URL.revokeObjectURL(media.url)), [media]);

  /** Any change to the chosen frame makes an earlier (or still running) detection stale. */
  const invalidate = () => {
    attempt.current += 1;
    setDetection(null);
    setNotice('');
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    invalidate();
    setMirrored(null);
    setDeclaredHand(null);
    const file = event.target.files?.[0];
    const kind = file?.type.startsWith('video/') ? 'video' : file?.type.startsWith('image/') ? 'image' : null;
    if (!file || !kind) {
      setMedia(null);
      if (file) setNotice('Choose an image or video file.');
      return;
    }
    setMediaTimeS(0);
    setPaused(true);
    setMedia({ kind, url: URL.createObjectURL(file) });
  };

  const detect = (element: HTMLImageElement | HTMLVideoElement, frameTimeS: number | null) => {
    const mine = ++attempt.current;
    setDetection(null);
    setNotice('Detecting the hand in the file…');
    detector.detect(element).then(
      (found) => {
        if (mine !== attempt.current) return;
        setDetection({ ...found, quality: evaluateFrameQuality(found.luminance, found.frame), mediaTimeS: frameTimeS });
        setNotice('');
      },
      () => mine === attempt.current && setNotice('Hand detection failed. Try again or choose another file.'),
    );
  };

  const detectPausedFrame = () => {
    const v = video.current;
    if (v && v.paused && v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) detect(v, v.currentTime);
  };

  const signerHand = detection && mirrored !== null ? sourceHand(detection.detectedHand, mirrored) : null;
  const ready =
    detection?.quality.code === 'READY' &&
    detection.frame !== null &&
    mirrored !== null &&
    declaredHand !== null &&
    sourceTitle.trim() !== '' &&
    sourceUrl.trim() !== '';

  const download = () => {
    if (!ready || !detection.frame) return;
    const frame = unmirrorFrame(detection.frame, mirrored);
    exporter.exportCapture({
      schemaVersion: 1,
      signId: sign.id,
      coordinateSpace: 'MEDIAPIPE_IMAGE_NORMALIZED',
      frame: { width: frame.width, height: frame.height, landmarks: frame.landmarks.map(({ x, y, z }) => ({ x, y, z })) },
      handedness: declaredHand,
      provenance: {
        sourceTitle: titleAtMediaTime(sourceTitle.trim(), detection.mediaTimeS),
        sourceUrl: sourceUrl.trim(),
        capturedBy,
        reviewedBy: null,
        reviewedOn: null,
      },
    });
  };

  return (
    <section aria-labelledby="file-capture-heading">
      <h4 id="file-capture-heading">Capture from image or video file</h4>
      <p>
        Use a real FSL signer&apos;s image or video only if its licence permits deriving landmarks, and credit it in
        Source title and Source URL (both required here). The file stays on this computer; only landmark numbers are
        downloaded.
      </p>
      <p>
        <label>
          Image or video file <input type="file" accept="image/*,video/*" onChange={choose} />
        </label>
      </p>
      {media?.kind === 'image' && (
        <p>
          <img
            key={media.url}
            src={media.url}
            alt="Chosen image"
            width={320}
            onLoad={(e) => detect(e.currentTarget, null)}
            onError={() => setNotice('This image could not be opened.')}
          />
        </p>
      )}
      {media?.kind === 'video' && (
        <>
          <p>
            <video
              key={media.url}
              ref={video}
              src={media.url}
              aria-label="Chosen video"
              width={320}
              controls
              muted
              playsInline
              preload="auto"
              onLoadedData={(e) => setMediaTimeS(e.currentTarget.currentTime)}
              onSeeking={invalidate}
              onSeeked={(e) => setMediaTimeS(e.currentTarget.currentTime)}
              onTimeUpdate={(e) => setMediaTimeS(e.currentTarget.currentTime)}
              onPlay={() => {
                setPaused(false);
                invalidate();
              }}
              onPause={() => setPaused(true)}
              onError={() => setNotice('This video could not be opened.')}
            />
          </p>
          <p>Media time: {mediaTimeS.toFixed(2)}s</p>
          <p>
            <button type="button" disabled={!paused} onClick={detectPausedFrame}>
              Detect paused frame
            </button>
          </p>
        </>
      )}
      <p aria-live="polite">{notice}</p>
      <p>File frame quality: {detection ? detection.quality.code : 'not detected yet'}</p>
      {detection && <p>{detection.quality.tip}</p>}
      <fieldset>
        <legend>Source is horizontally mirrored</legend>
        <label>
          <input type="radio" name="file-mirrored" checked={mirrored === true} onChange={() => setMirrored(true)} /> Mirrored
        </label>{' '}
        <label>
          <input type="radio" name="file-mirrored" checked={mirrored === false} onChange={() => setMirrored(false)} /> Not
          mirrored
        </label>
      </fieldset>
      <fieldset>
        <legend>Signer&apos;s actual hand</legend>
        <label>
          <input type="radio" name="file-hand" checked={declaredHand === 'RIGHT'} onChange={() => setDeclaredHand('RIGHT')} />{' '}
          Right hand
        </label>{' '}
        <label>
          <input type="radio" name="file-hand" checked={declaredHand === 'LEFT'} onChange={() => setDeclaredHand('LEFT')} />{' '}
          Left hand
        </label>
      </fieldset>
      {detection && mirrored !== null && <p>Detected signer&apos;s hand: {handLabel(signerHand)}</p>}
      {declaredHand && signerHand && declaredHand !== signerHand && (
        <p>The declared hand differs from the detected hand. Check the source before review.</p>
      )}
      <button type="button" disabled={!ready} onClick={download}>
        Download reference pose JSON from file
      </button>
    </section>
  );
}
