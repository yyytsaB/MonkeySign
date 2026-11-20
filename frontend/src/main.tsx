// Composition root: the only place that knows every concrete adapter.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createCatalogService } from './application/catalog/catalogService';
import { createPracticeSessionService } from './application/practice/practiceSessionService';
import { App } from './adapters/primary/ui/App';
import { createFixtureHandTracker } from './adapters/secondary/mediapipe/fixtureHandTrackerAdapter';
import { createMediaPipeHandTracker } from './adapters/secondary/mediapipe/mediaPipeHandTrackerAdapter';
import { createJsonCatalogRepository } from './adapters/secondary/content/jsonCatalogRepositoryAdapter';
import { createLocalStorageThemeAdapter } from './adapters/secondary/storage/localStorageThemeAdapter';
import './styles.css';

const catalog = createCatalogService(createJsonCatalogRepository(), {
  reviewedOnly: import.meta.env.VITE_REVIEWED_ONLY === 'true',
});
// Practice renders this <video>; the camera adapter receives it at construction, never through a port.
const cameraVideo: { current: HTMLVideoElement | null } = { current: null };
// Chosen when the learner clicks Enable camera: the DEV-only E2E fixture if injected, else the real camera.
const createTracker = () => {
  if (import.meta.env.DEV && window.__HANDSON_TEST_LANDMARKS__ !== undefined) {
    return createFixtureHandTracker(window.__HANDSON_TEST_LANDMARKS__);
  }
  if (!cameraVideo.current) throw new Error('UNSUPPORTED');
  return createMediaPipeHandTracker(cameraVideo.current);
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
        cameraVideo={cameraVideo}
        themeStorage={createLocalStorageThemeAdapter()}
        initialModuleSlug={initialModuleSlug}
        initialPracticeId={initialPracticeId}
      />
    </StrictMode>,
  );
}
