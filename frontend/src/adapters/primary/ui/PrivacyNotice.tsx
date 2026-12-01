import { useEffect } from 'react';
import { CameraHelp } from './CameraHelp';

const NOTICE_EN =
  'Camera runs only in this browser. No camera video or images are recorded, saved, or uploaded. If you are under 18, ask a parent, guardian, or teacher before enabling the camera, or choose Camera-Free Self-Check Mode. No name, age, email, or account is needed.';
const NOTICE_FIL =
  'Sa browser na ito lamang pinoproseso ang kamera. Walang video o larawan mula sa kamera ang nire-record, sine-save, o ina-upload. Kung wala ka pang 18 taong gulang, magpaalam muna sa magulang, tagapag-alaga, o guro bago buksan ang kamera, o piliin ang Camera-Free Self-Check Mode. Hindi kailangan ang pangalan, edad, email, o account.';
/**
 * Bilingual Minor & Guardian Privacy Notice, shown before any camera permission request. `onShow` runs once it is on
 * screen: the camera screens get the hand tracker ready while it is read (never the camera itself). Camera help follows,
 * opened when `cameraFailed`.
 */
export function PrivacyNotice({
  heading: Heading = 'h3',
  onShow,
  cameraFailed = false,
  help = true,
}: {
  heading?: 'h2' | 'h3';
  onShow?: () => void;
  cameraFailed?: boolean;
  /** Camera help follows the notice, unless the caller places it (the camera dialog keeps it apart). */
  help?: boolean;
}) {
  useEffect(() => onShow?.(), [onShow]);
  return (
    <>
      <Heading>Minor &amp; Guardian Privacy Notice</Heading>
      <p>{NOTICE_EN}</p>
      <p lang="fil">{NOTICE_FIL}</p>
      {help && <CameraHelp open={cameraFailed} />}
    </>
  );
}
