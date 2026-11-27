import { useEffect, useId, useState } from 'react';
import type { TrackerStartFailure } from '../../../domain/practice/trackerStartFailure';

/** What went wrong and the first thing to do, the same on every camera screen. */
const REASON: Record<TrackerStartFailure, string> = {
  PERMISSION_DENIED: 'Camera permission was denied. Allow camera access for this site and try again',
  CAMERA_BUSY: 'Another app is using the camera (Zoom, Meet, Messenger…). Close it and try again',
  NO_CAMERA: 'No camera was found. Connect a camera and try again',
  UNSUPPORTED: 'This browser cannot use a camera here. Try another browser',
  PLAYBACK_FAILED: 'The camera video could not start playing. Try again',
  MODEL_FAILED: 'Hand tracking could not run on this device. Try again',
};

/** The failure line; `otherwise` names the screen's own way on without the camera ("carry on without it"). */
/** A camera stopped by leaving the page (hidden tab, ended track): it never restarts by itself. */
export const CAMERA_PAUSED = 'Camera paused. Select Enable camera to continue.';

export const cameraAdvice = (reason: TrackerStartFailure | null, otherwise?: string) =>
  `${REASON[reason ?? 'UNSUPPORTED']}${otherwise ? `, or ${otherwise}` : ''}.`;

/**
 * Written camera troubleshooting, under every privacy notice: closed until wanted, opened when the camera fails.
 * Text only (low-fi): no screenshots of browser menus. A button, not <details>: buttons already have 44 px targets.
 */
export function CameraHelp({ open = false }: { open?: boolean }) {
  const id = useId();
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) setShown(true); // a failure opens it; the learner can still close it
  }, [open]);
  return (
    <div className="camera-help">
      <button type="button" aria-expanded={shown} aria-controls={id} onClick={() => setShown((s) => !s)}>
        Camera help
      </button>
      <ul id={id} hidden={!shown}>
        <li>
          <strong>Camera blocked:</strong> In Chrome or Edge, select the icon at the left of the address bar, set Camera
          to Allow, then reload the page. On a school computer the camera may be turned off: ask your teacher.
        </li>
        <li>
          {/* Tabs of the same browser share one camera; another app or browser can hold it (user test, Nov 26). */}
          <strong>Camera busy:</strong> Close Zoom, Google Meet, Messenger, the Windows Camera app or another browser
          that uses the camera, then try again.
        </li>
        <li>
          <strong>No camera found:</strong> Connect or switch on the camera (some laptops have a switch or a key with a
          camera icon), then try again.
        </li>
        <li>
          <strong>Hand not found or too dark:</strong> Face a window or a lamp, and keep your whole hand and wrist in the
          picture, about an arm&apos;s length from the camera.
        </li>
        <li>
          <strong>Slow laptop:</strong> Close other tabs and apps. On a slow device checking takes longer; the page says
          so and keeps working.
        </li>
        <li>
          <strong>No camera at all:</strong> Every sign can be learned without one: Camera-Free Self-Check Mode in
          practice, picture picks in lessons.
        </li>
      </ul>
    </div>
  );
}
