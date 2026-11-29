import { CircleCheck } from 'lucide-react';
import type { FslSignItem, ReferenceMedia } from '../../../domain/content/catalog.types';

const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';

/** One FSL reference: identity, honest provenance, bilingual meanings, captioned media. */
interface SignCardProps {
  sign: FslSignItem;
  /** When given, the card offers a Practice button (module list only). */
  onPractice?: () => void;
  practiceButtonRef?: (el: HTMLButtonElement | null) => void;
  /**
   * "intro": a lesson's new sign, centred (the design): name, large picture, meanings, then provenance. "compact": the
   * same without the picture (Try it shows it beside the camera instead). "tile": the module page's photo grid (the
   * long reference note stays in the Sign Dictionary's card).
   */
  variant?: 'card' | 'intro' | 'compact' | 'tile';
  /** The sign reached full mastery on this device: a "Mastered" tick (icon and word, never colour alone). */
  mastered?: boolean;
}

export function SignCard({ sign, onPractice, practiceButtonRef, variant = 'card', mastered = false }: SignCardProps) {
  const headingId = `sign-${sign.id}`;
  const credit = sign.creditSource;
  const intro = variant === 'intro' || variant === 'compact';
  // Synthetic placeholder media say so in their own caption; real signer media must not be labelled synthetic.
  const badge = credit.verificationStatus === 'PROTOTYPE_SEED' && (
    <p className="prototype-badge">
      <strong>{PROTOTYPE_BADGE}</strong>
    </p>
  );
  const meanings = (
    <dl className="sign-meanings">
      <dt>Filipino</dt>
      <dd lang="fil">{sign.filipinoMeaning}</dd>
      <dt>English</dt>
      <dd>{sign.englishMeaning}</dd>
    </dl>
  );
  const media = sign.referenceMedia.map((m) => <MediaFigure key={m.src} media={m} />);
  // The long reference note opens on request (user decision, Nov 29); the label and the source stay visible.
  const about = sign.fslUsageNote && (
    <details className="about-reference">
      <summary>About this reference</summary>
      <p>{sign.fslUsageNote}</p>
    </details>
  );
  return (
    <article
      aria-labelledby={headingId}
      className={intro ? `sign-intro${variant === 'compact' ? ' is-compact' : ''}` : variant === 'tile' ? 'sign-tile' : 'sign-card'}
    >
      {intro && (
        <p className="sign-kicker" aria-hidden="true">
          New sign
        </p>
      )}
      <div className="sign-card-head">
        <h3 id={headingId}>{sign.fslGloss}</h3>
        {mastered && (
          <span className="mastered-tick">
            <CircleCheck aria-hidden="true" size={14} /> Mastered
          </span>
        )}
      </div>
      {intro ? (
        <>
          {variant === 'intro' && <div className="sign-media">{media}</div>}
          {meanings}
          {badge}
          {about}
        </>
      ) : variant === 'tile' ? (
        <>
          <div className="sign-media">{media}</div>
          {meanings}
          {badge}
        </>
      ) : (
        <>
          {badge}
          {meanings}
          {media}
          {about}
        </>
      )}
      <p className="fine-print">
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
