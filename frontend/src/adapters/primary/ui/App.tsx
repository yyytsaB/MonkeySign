import { lazy, Suspense, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import type { Theme, ThemeStoragePort } from '../../../ports/outbound/themeStoragePort';
import type { DevRecorder } from './PoseRecorder';
import { SignCard } from './SignReference';

// Practice code loads only when a learner opens practice; the MediaPipe SDK only on Enable camera.
const PracticeView = lazy(() => import('./PracticeView'));

export interface AppProps {
  catalog: CatalogQueryPort;
  practice: PracticeSessionPort;
  /** Filled by the practice view with its live camera <video> for the camera adapter. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
  /** DEV + ?devRecord=1 only. */
  devRecorder?: DevRecorder;
  themeStorage: ThemeStoragePort;
  initialModuleSlug?: string;
  initialPracticeId?: string;
}

const NO_REVIEWED = 'Reviewed teaching references are not available yet';

export function App({ catalog, practice, cameraVideo, devRecorder, themeStorage, initialModuleSlug, initialPracticeId }: AppProps) {
  const [theme, setTheme] = useState<Theme>(() => themeStorage.readTheme());
  const modules = useMemo(() => catalog.loadFslCatalog().modules, [catalog]);
  const [selectedSlug, setSelectedSlug] = useState(() =>
    initialModuleSlug && catalog.getModuleBySlug(initialModuleSlug) ? initialModuleSlug : null,
  );
  const [practiceId, setPracticeId] = useState(() => (selectedSlug && initialPracticeId) || null);
  const selected = modules.find((m) => m.slug === selectedSlug);
  const practiceSign = selected?.signs.find((s) => s.id === practiceId);

  const detailHeading = useRef<HTMLHeadingElement>(null);
  const openButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const practiceButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  // A direct ?module= link has no clicked button, so return focus to that module's button.
  const returnFocusTo = useRef<string | null>(selectedSlug);
  // Sign whose Practice button opened the current practice; null for direct links.
  const practiceOpener = useRef<string | null>(null);

  const openModule = (slug: string) => {
    returnFocusTo.current = slug;
    setSelectedSlug(slug);
  };
  const backToModules = () => setSelectedSlug(null);
  const openPractice = (signId: string) => {
    practiceOpener.current = signId;
    setPracticeId(signId);
  };
  const closePractice = () => setPracticeId(null);
  const toggleTheme = () => {
    const next: Theme = theme === 'high-contrast' ? 'standard' : 'high-contrast';
    setTheme(next);
    themeStorage.writeTheme(next);
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Keep the address shareable: ?module=<slug>&practice=<sign-id>.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.search = '';
    if (selectedSlug) url.searchParams.set('module', selectedSlug);
    if (selectedSlug && practiceId) url.searchParams.set('practice', practiceId);
    window.history.replaceState(null, '', url);
  }, [selectedSlug, practiceId]);

  // Focus follows the view; Escape closes only the innermost open view.
  useEffect(() => {
    if (practiceId) {
      const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setPracticeId(null);
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    if (selectedSlug) {
      const opener = practiceOpener.current;
      practiceOpener.current = null;
      (opener ? practiceButtons.current[opener] : detailHeading.current)?.focus();
      const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setSelectedSlug(null);
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    if (returnFocusTo.current) openButtons.current[returnFocusTo.current]?.focus();
  }, [selectedSlug, practiceId]);

  let view;
  if (selected && practiceId) {
    view = (
      <Suspense fallback={<p>Loading practice…</p>}>
        <PracticeView
          practice={practice}
          sign={practiceSign}
          cameraVideo={cameraVideo}
          devRecorder={devRecorder}
          onBack={closePractice}
        />
      </Suspense>
    );
  } else if (selected) {
    view = (
      <ModuleDetail
        module={selected}
        headingRef={detailHeading}
        onBack={backToModules}
        onPractice={openPractice}
        practiceButtonRef={(id, el) => void (practiceButtons.current[id] = el)}
      />
    );
  } else if (modules.length === 0) {
    view = <p>{NO_REVIEWED}</p>;
  } else {
    view = (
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
    );
  }

  return (
    <main>
      <p>Filipino Sign Language (FSL)</p>
      <h1>Learn Filipino Sign Language</h1>
      <button type="button" aria-pressed={theme === 'high-contrast'} onClick={toggleTheme}>
        High contrast
      </button>
      {view}
    </main>
  );
}

interface ModuleDetailProps {
  module: LessonModule;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onPractice: (signId: string) => void;
  practiceButtonRef: (signId: string, el: HTMLButtonElement | null) => void;
}

function ModuleDetail({ module, headingRef, onBack, onPractice, practiceButtonRef }: ModuleDetailProps) {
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
        <SignCard
          key={sign.id}
          sign={sign}
          onPractice={() => onPractice(sign.id)}
          practiceButtonRef={(el) => practiceButtonRef(sign.id, el)}
        />
      ))}
    </section>
  );
}
