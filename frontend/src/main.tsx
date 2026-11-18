// Composition root: the only place that knows every concrete adapter.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createCatalogService } from './application/catalog/catalogService';
import { createPracticeSessionService } from './application/practice/practiceSessionService';
import { App } from './adapters/primary/ui/App';
import { createFixtureHandTracker } from './adapters/secondary/mediapipe/fixtureHandTrackerAdapter';
import { createJsonCatalogRepository } from './adapters/secondary/content/jsonCatalogRepositoryAdapter';
import { createLocalStorageThemeAdapter } from './adapters/secondary/storage/localStorageThemeAdapter';
import './styles.css';

const catalog = createCatalogService(createJsonCatalogRepository(), {
  reviewedOnly: import.meta.env.VITE_REVIEWED_ONLY === 'true',
});
// Chosen when the learner clicks Enable camera. The real MediaPipe adapter is not wired yet.
const createTracker = () => {
  if (import.meta.env.DEV && window.__HANDSON_TEST_LANDMARKS__ !== undefined) {
    return createFixtureHandTracker(window.__HANDSON_TEST_LANDMARKS__);
  }
  throw new Error('UNSUPPORTED');
};
const practice = createPracticeSessionService(catalog, createTracker);
const params = new URLSearchParams(window.location.search);
const initialModuleSlug = params.get('module') ?? undefined;
const initialPracticeId = params.get('practice') ?? undefined;

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App
        catalog={catalog}
        practice={practice}
        themeStorage={createLocalStorageThemeAdapter()}
        initialModuleSlug={initialModuleSlug}
        initialPracticeId={initialPracticeId}
      />
    </StrictMode>,
  );
}
