import type { HandednessMode, RawLandmarkFrame } from '../../domain/content/catalog.types';

/** F3 capture envelope: raw image-space landmarks plus provenance. A candidate, never a reviewed reference. */
export interface ReferencePoseCapture {
  schemaVersion: 1;
  signId: string;
  coordinateSpace: 'MEDIAPIPE_IMAGE_NORMALIZED';
  frame: RawLandmarkFrame;
  handedness: HandednessMode;
  /** The other hand of a two-hand sign, from the same camera sample. Absent for one-hand signs. */
  otherHand?: { frame: RawLandmarkFrame; handedness: HandednessMode };
  provenance: {
    sourceTitle: string;
    sourceUrl: string;
    /** A non-identifying team role or alias, never a learner's name. */
    capturedBy: string;
    reviewedBy: string | null;
    reviewedOn: string | null;
  };
}

/** Driven port: hands one deliberate capture to the developer (a local download). DEV-only. */
export interface PoseExporterPort {
  exportCapture(capture: ReferencePoseCapture): void;
  /** Releases anything still held (e.g. temporary download URLs). */
  dispose(): void;
}
