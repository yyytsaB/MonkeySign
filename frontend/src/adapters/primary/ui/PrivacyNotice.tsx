const NOTICE_EN =
  'Camera runs only in this browser. No camera video or images are recorded, saved, or uploaded. If you are under 18, ask a parent, guardian, or teacher before enabling the camera, or choose Camera-Free Self-Check Mode. No name, age, email, or account is needed.';
const NOTICE_FIL =
  'Sa browser na ito lamang pinoproseso ang kamera. Walang video o larawan mula sa kamera ang nire-record, sine-save, o ina-upload. Kung wala ka pang 18 taong gulang, magpaalam muna sa magulang, tagapag-alaga, o guro bago buksan ang kamera, o piliin ang Camera-Free Self-Check Mode. Hindi kailangan ang pangalan, edad, email, o account.';
/** Bilingual Minor & Guardian Privacy Notice, shown before any camera permission request. */
export function PrivacyNotice({ heading: Heading = 'h3' }: { heading?: 'h2' | 'h3' }) {
  return (
    <>
      <Heading>Minor &amp; Guardian Privacy Notice</Heading>
      <p>{NOTICE_EN}</p>
      <p lang="fil">{NOTICE_FIL}</p>
    </>
  );
}
