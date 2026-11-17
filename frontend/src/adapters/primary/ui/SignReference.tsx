import type { FslSignItem, ReferenceMedia } from '../../../domain/content/catalog.types';

const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';
const SYNTHETIC_NOTICE = 'Synthetic demonstration — not an FSL teaching reference';

/** One FSL reference: identity, honest provenance, bilingual meanings, captioned media. */
interface SignCardProps {
  sign: FslSignItem;
  /** When given, the card offers a Practice button (module list only). */
  onPractice?: () => void;
  practiceButtonRef?: (el: HTMLButtonElement | null) => void;
}

export function SignCard({ sign, onPractice, practiceButtonRef }: SignCardProps) {
  const headingId = `sign-${sign.id}`;
  const credit = sign.creditSource;
  return (
    <article aria-labelledby={headingId}>
      <h3 id={headingId}>{sign.fslGloss}</h3>
      {credit.verificationStatus === 'PROTOTYPE_SEED' && (
        <>
          <p>
            <strong>{PROTOTYPE_BADGE}</strong>
          </p>
          <p>{SYNTHETIC_NOTICE}</p>
        </>
      )}
      <dl>
        <dt>Filipino</dt>
        <dd lang="fil">{sign.filipinoMeaning}</dd>
        <dt>English</dt>
        <dd>{sign.englishMeaning}</dd>
      </dl>
      {sign.fslUsageNote && <p>{sign.fslUsageNote}</p>}
      {sign.referenceMedia.map((media) => (
        <MediaFigure key={media.src} media={media} />
      ))}
      <p>
        Source:{' '}
        {credit.url ? <a href={credit.url}>{credit.title}</a> : credit.title}
        {credit.verificationStatus === 'REVIEWED' && ` — reviewed by ${credit.reviewedBy} on ${credit.reviewedOn}`}
      </p>
      {onPractice && (
        <button type="button" ref={practiceButtonRef} onClick={onPractice}>
          Practice {sign.englishMeaning}
        </button>
      )}
    </article>
  );
}

export function MediaFigure({ media }: { media: ReferenceMedia }) {
  return (
    <figure>
      {media.type === 'VIDEO' ? (
        <video controls preload="metadata" width={320} src={media.src}>
          <track default kind="captions" src={media.captions.src} srcLang={media.captions.language} label="Captions" />
        </video>
      ) : (
        <img src={media.src} alt={media.description} width={160} />
      )}
      <figcaption>{media.description}</figcaption>
    </figure>
  );
}
