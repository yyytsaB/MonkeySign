import { Check, ChevronRight, CircleCheck, Plus } from 'lucide-react';
import type { FslSignItem, ReferenceMedia } from '../../../domain/content/catalog.types';
import { usePrefersReducedMotion } from './useReducedMotion';

const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';

/** One FSL reference: identity, honest provenance, bilingual meanings, captioned media. */
interface SignCardProps {
  sign: FslSignItem;
  /** When given, the card offers a Practice button (module list only). */
  onPractice?: () => void;
  practiceButtonRef?: (el: HTMLButtonElement | null) => void;
  /**
   * "intro": a lesson's new sign, centred (the design): name, large picture, meanings, then provenance. "compact": Try
   * it's one-line header (the picture is beside the camera instead). "tile": the module page's photo grid (the long
   * reference note stays in the Sign Dictionary's card). "dictionary": the Sign Dictionary's tile (picture, name,
   * meanings; the note and the source behind About this reference). "reference": Practice's reference card, and the
   * Dictionary's one result (`featured`: picture beside the words).
   */
  variant?: 'card' | 'intro' | 'compact' | 'tile' | 'dictionary' | 'reference';
  featured?: boolean;
  /** The sign reached full mastery on this device: a "Mastered" tick (icon and word, never colour alone). */
  mastered?: boolean;
}

export function SignCard({ sign, onPractice, practiceButtonRef, variant = 'card', mastered = false, featured = false }: SignCardProps) {
  const headingId = `sign-${sign.id}`;
  const credit = sign.creditSource;
  const intro = variant === 'intro';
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
  const source = (
    <>
      Source: {credit.url ? <a href={credit.url}>{credit.title}</a> : credit.title}
      {credit.verificationStatus === 'REVIEWED' && ` — reviewed by ${credit.reviewedBy} on ${credit.reviewedOn}`}
    </>
  );
  // A tile opens its practice from anywhere on it (M11 audit): one quiet link stretched over the tile instead of a
  // boxed Practice button on every tile. Its name says which sign it practises.
  const tileLink = onPractice && (
    <button type="button" className="tile-link" ref={practiceButtonRef} aria-label={`Practice ${sign.englishMeaning}`} onClick={onPractice}>
      Practice <ChevronRight aria-hidden="true" size={16} strokeWidth={2.6} />
    </button>
  );
  const video = (m: Extract<ReferenceMedia, { type: 'VIDEO' }>, label?: string) => (
    <SignVideo src={m.src} captions={m.captions} label={label} inGrid={variant === 'dictionary'} />
  );
  if (variant === 'dictionary')
    // The Sign Dictionary (Neon pass 4): a light tile. The page says once that the references are prototypes; each
    // tile's long note and source open on request, and its picture's description (alt text) says what it is.
    return (
      <article aria-labelledby={headingId} className={`sign-tile is-dictionary${onPractice ? ' has-link' : ''}`}>
        {sign.referenceMedia.map((m) =>
          m.type === 'VIDEO' ? (
            <div key={m.src} className="tile-video">
              {video(m, m.description)}
            </div>
          ) : (
            <img key={m.src} className="tile-thumb" src={m.src} alt={m.description} width={180} height={180} />
          ),
        )}
        <div className="tile-head">
          <h3 id={headingId}>{sign.fslGloss}</h3>
          {mastered && (
            <span className="tile-mastered" title="Mastered">
              <Check aria-hidden="true" size={13} strokeWidth={3} />
              <span className="visually-hidden">Mastered</span>
            </span>
          )}
        </div>
        <p className="tile-meanings">
          <strong lang="fil">{sign.filipinoMeaning}</strong> · {sign.englishMeaning}
        </p>
        <details className="about-reference">
          <summary>About this reference</summary>
          {sign.fslUsageNote && <p>{sign.fslUsageNote}</p>}
          <p>{source}</p>
        </details>
        {tileLink}
      </article>
    );
  if (variant === 'reference')
    // Practice's reference card (Neon pass 4): name and label, the picture or captioned video, the two meanings as
    // rows, the note on request, the source. Featured (the Dictionary's one result): the picture beside the words.
    return (
      <article aria-labelledby={headingId} className={featured ? 'sign-reference is-featured' : 'sign-reference'}>
        <div className="ref-head">
          <h3 id={headingId} className={sign.fslGloss.length > 3 ? 'is-phrase' : undefined}>
            {sign.fslGloss}
          </h3>
          {mastered && (
            <span className="mastered-tick">
              <CircleCheck aria-hidden="true" size={14} /> Mastered
            </span>
          )}
          {credit.verificationStatus === 'PROTOTYPE_SEED' && <span className="proto-pill">{PROTOTYPE_BADGE}</span>}
        </div>
        {sign.referenceMedia.map((m) => (
          <figure key={m.src} className="ref-figure">
            {m.type === 'VIDEO' ? video(m) : <img className="ref-photo" src={m.src} alt={m.description} width={248} height={248} />}
            <figcaption>{m.description}</figcaption>
          </figure>
        ))}
        <dl className="meanings-list">
          <div>
            <dt>Filipino</dt>
            <dd lang="fil">{sign.filipinoMeaning}</dd>
          </div>
          <div>
            <dt>English</dt>
            <dd>{sign.englishMeaning}</dd>
          </div>
        </dl>
        {about}
        <p className="fine-print">{source}</p>
        {onPractice && (
          <button type="button" className="primary" ref={practiceButtonRef} onClick={onPractice}>
            Practice {sign.englishMeaning}
          </button>
        )}
      </article>
    );
  if (variant === 'compact')
    // Try it (the design, Nov 29): a one-line header over the photo and the camera: kicker, the name beside its two
    // meanings. The step's full card (provenance, About) was shown just before Try it; the camera repeats the label.
    return (
      <article aria-labelledby={headingId} className="sign-intro is-compact">
        <p className="sign-kicker-row" aria-hidden="true">
          <span className="sign-kicker">
            <Plus size={14} strokeWidth={2.6} /> New sign
          </span>
          <span className="practice-note">Practice only — not scored</span>
        </p>
        <div className="sign-heading-row">
          <h3 id={headingId}>{sign.fslGloss}</h3>
          <dl className="sign-meanings-inline">
            <div>
              <dt>Filipino</dt>
              <dd lang="fil">{sign.filipinoMeaning}</dd>
            </div>
            <div>
              <dt>English</dt>
              <dd>{sign.englishMeaning}</dd>
            </div>
          </dl>
        </div>
      </article>
    );
  if (variant === 'tile')
    // The module page's photo grid (the design): picture, name and tick; the section says what the pictures are, and
    // each sign's full notes and source are in the Sign Dictionary. A video keeps its caption (a synthetic placeholder
    // says so there).
    return (
      <article aria-labelledby={headingId} className={`sign-tile${onPractice ? ' has-link' : ''}`}>
        <div className="sign-media">
          {sign.referenceMedia.map((m) =>
            m.type === 'VIDEO' ? <MediaFigure key={m.src} media={m} inGrid /> : <img key={m.src} src={m.src} alt={m.description} width={120} />,
          )}
        </div>
        <div className="sign-tile-foot">
          <h3 id={headingId}>{sign.fslGloss}</h3>
          {mastered && (
            <span className="tile-tick">
              <CircleCheck aria-hidden="true" size={16} />
              <span className="visually-hidden">Mastered</span>
            </span>
          )}
        </div>
        {tileLink}
      </article>
    );
  return (
    <article
      aria-labelledby={headingId}
      className={intro ? 'sign-intro' : 'sign-card'}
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
          <div className="sign-media">{media}</div>
          {meanings}
          {badge}
          {about}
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

/**
 * A sign's video (user request after the HCI demo, Dec 3): it plays by itself and loops, so the movement can be watched
 * again and again without reaching for Play. Muted (the videos have no sound), with its controls to pause it. In a
 * grid of signs (a module's tiles, the dictionary) a video plays only while pointed at or focused, so a page never
 * fills with moving videos; with reduced motion nothing plays until Play is pressed.
 */
export function SignVideo({
  src,
  captions,
  label,
  width,
  inGrid = false,
}: {
  src: string;
  captions?: { src: string; language: string };
  label?: string;
  width?: number;
  inGrid?: boolean;
}) {
  const reduce = usePrefersReducedMotion();
  const preview = inGrid && !reduce;
  const play = (e: { currentTarget: HTMLVideoElement }) => void e.currentTarget.play().catch(() => undefined);
  const pause = (e: { currentTarget: HTMLVideoElement }) => e.currentTarget.pause();
  return (
    <video
      controls
      muted
      loop
      playsInline
      autoPlay={!inGrid && !reduce}
      preload={inGrid || reduce ? 'metadata' : 'auto'}
      width={width}
      src={src}
      aria-label={label}
      onMouseEnter={preview ? play : undefined}
      onMouseLeave={preview ? pause : undefined}
      onFocus={preview ? play : undefined}
      onBlur={preview ? pause : undefined}
    >
      {captions && <track default kind="captions" src={captions.src} srcLang={captions.language} label="Captions" />}
    </video>
  );
}

export function MediaFigure({ media, inGrid = false }: { media: ReferenceMedia; inGrid?: boolean }) {
  return (
    <figure>
      {media.type === 'VIDEO' ? (
        <SignVideo src={media.src} captions={media.captions} width={320} inGrid={inGrid} />
      ) : (
        <img src={media.src} alt={media.description} width={160} />
      )}
      <figcaption>{media.description}</figcaption>
    </figure>
  );
}
