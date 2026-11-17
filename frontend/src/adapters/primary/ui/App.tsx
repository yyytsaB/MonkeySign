import { useEffect, useMemo, useRef, useState } from 'react';
import type { FslSignItem, LessonModule, ReferenceMedia } from '../../../domain/content/catalog.types';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import type { Theme, ThemeStoragePort } from '../../../ports/outbound/themeStoragePort';

export interface AppProps {
  catalog: CatalogQueryPort;
  themeStorage: ThemeStoragePort;
  initialModuleSlug?: string;
}

const PROTOTYPE_BADGE = 'Prototype reference — pending FSL educator review';
const SYNTHETIC_NOTICE = 'Synthetic demonstration — not an FSL teaching reference';
const NO_REVIEWED = 'Reviewed teaching references are not available yet';

export function App({ catalog, themeStorage, initialModuleSlug }: AppProps) {
  const [theme, setTheme] = useState<Theme>(() => themeStorage.readTheme());
  const modules = useMemo(() => catalog.loadFslCatalog().modules, [catalog]);
  const [selectedSlug, setSelectedSlug] = useState(() =>
    initialModuleSlug && catalog.getModuleBySlug(initialModuleSlug) ? initialModuleSlug : null,
  );
  const selected = modules.find((m) => m.slug === selectedSlug);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const openButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  // A direct ?module= link has no clicked button, so return focus to that module's button.
  const returnFocusTo = useRef<string | null>(selectedSlug);

  const openModule = (slug: string) => {
    returnFocusTo.current = slug;
    setSelectedSlug(slug);
  };
  const backToModules = () => setSelectedSlug(null);
  const toggleTheme = () => {
    const next: Theme = theme === 'high-contrast' ? 'standard' : 'high-contrast';
    setTheme(next);
    themeStorage.writeTheme(next);
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (selectedSlug) {
      detailHeading.current?.focus();
      const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setSelectedSlug(null);
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    if (returnFocusTo.current) openButtons.current[returnFocusTo.current]?.focus();
  }, [selectedSlug]);

  return (
    <main>
      <p>Filipino Sign Language (FSL)</p>
      <h1>Learn Filipino Sign Language</h1>
      <button type="button" aria-pressed={theme === 'high-contrast'} onClick={toggleTheme}>
        High contrast
      </button>
      {selected ? (
        <ModuleDetail module={selected} headingRef={detailHeading} onBack={backToModules} />
      ) : modules.length === 0 ? (
        <p>{NO_REVIEWED}</p>
      ) : (
        <ul>
          {modules.map((m) => (
            <li key={m.slug}>
              <button type="button" ref={(el) => void (openButtons.current[m.slug] = el)} onClick={() => openModule(m.slug)}>
                Open {m.titleEnglish}
              </button>{' '}
              <span lang="fil">{m.titleFilipino}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

interface ModuleDetailProps {
  module: LessonModule;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
}

function ModuleDetail({ module, headingRef, onBack }: ModuleDetailProps) {
  return (
    <section aria-labelledby="module-heading">
      <h2 id="module-heading" ref={headingRef} tabIndex={-1}>
        {module.titleEnglish}
      </h2>
      <p lang="fil">{module.titleFilipino}</p>
      {module.notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
      <button type="button" onClick={onBack}>
        Back to modules
      </button>
      {module.signs.map((sign) => (
        <SignCard key={sign.id} sign={sign} />
      ))}
    </section>
  );
}

function SignCard({ sign }: { sign: FslSignItem }) {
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
    </article>
  );
}

function MediaFigure({ media }: { media: ReferenceMedia }) {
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
