// Composition root: the only place that knows every concrete adapter.
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createCatalogService } from './application/catalog/catalogService';
import { withTwoHandRecordingStandIns } from './adapters/secondary/content/twoHandRecordingStandIn';
import { createLessonQuizService } from './application/lesson/lessonQuizService';
import { createSpeedrunService } from './application/lesson/speedrunService';
import { createBossFightService } from './application/lesson/bossFightService';
import { createAlphabetFinaleService } from './application/lesson/alphabetFinaleService';
import { createPracticeSessionService } from './application/practice/practiceSessionService';
import { App } from './adapters/primary/ui/App';
import { ErrorBoundary } from './adapters/primary/ui/ErrorBoundary';
import { DevCrash } from './adapters/primary/ui/DevCrash';
import { createFixtureHandTracker } from './adapters/secondary/mediapipe/fixtureHandTrackerAdapter';
import { createMediaPipeHandTracker } from './adapters/secondary/mediapipe/mediaPipeHandTrackerAdapter';
import { warmHandLandmarker } from './adapters/secondary/mediapipe/handLandmarkerLoader';
import { registerOfflineWorker } from './adapters/secondary/offline/registerOfflineWorker';
import { servedFromCache } from './adapters/secondary/offline/offlineMark';
import { createMediaPipeStillFrameDetector } from './adapters/secondary/mediapipe/mediaPipeStillFrameDetector';
import { createJsonCatalogRepository } from './adapters/secondary/content/jsonCatalogRepositoryAdapter';
import { createJsonLessonContentRepository } from './adapters/secondary/content/jsonLessonContentAdapter';
import { createJsonEvaluationContentRepository } from './adapters/secondary/content/jsonEvaluationContentAdapter';
import { createJsonPoseExporter } from './adapters/secondary/storage/jsonPoseExporterAdapter';
import { createLocalStorageThemeAdapter } from './adapters/secondary/storage/localStorageThemeAdapter';
import { createLocalStorageToneAdapter } from './adapters/secondary/storage/localStorageToneAdapter';
import { createLocalStorageWelcomeAdapter } from './adapters/secondary/storage/localStorageWelcomeAdapter';
import { createLocalStorageProgressAdapter } from './adapters/secondary/storage/localStorageProgressAdapter';
import { toLocalDate } from './adapters/secondary/clock/localDate';
import { createProgressService } from './application/progress/progressService';
import { createDailyReviewService } from './application/progress/dailyReviewService';
import { createEvaluationService } from './application/evaluation/evaluationService';
import './fonts.css';
import './styles.css';

// DEV recorder (?devRecord=1): two-hand self-check signs open with the camera so their team captures can be recorded.
const recording = import.meta.env.DEV && new URLSearchParams(window.location.search).get('devRecord') === '1';
const catalog = createCatalogService(recording ? withTwoHandRecordingStandIns(createJsonCatalogRepository()) : createJsonCatalogRepository(), {
  reviewedOnly: import.meta.env.VITE_REVIEWED_ONLY === 'true',
});
// Practice renders this <video>; the camera adapter receives it at construction, never through a port.
const cameraVideo: { current: HTMLVideoElement | null } = { current: null };
// Chosen when the learner clicks Enable camera: the DEV-only E2E fixture if injected, else the real camera.
let usingFixture = false;
const createTracker = () => {
  usingFixture = false;
  // The literal DEV check lets production builds drop the fixture and its window hook entirely.
  if (import.meta.env.DEV && window.__HANDSON_TEST_LANDMARKS__ !== undefined) {
    usingFixture = true;
    return createFixtureHandTracker(window.__HANDSON_TEST_LANDMARKS__);
  }
  if (!cameraVideo.current) throw new Error('UNSUPPORTED');
  return createMediaPipeHandTracker(cameraVideo.current);
};
// While a camera offer shows, the real tracker downloads and builds (once per page, never with Data Saver), so Enable
// camera does not wait for it. Never for the DEV fixture, which needs no model.
const warmUp = () => {
  if (import.meta.env.DEV && window.__HANDSON_TEST_LANDMARKS__ !== undefined) return;
  warmHandLandmarker();
};
const practice = createPracticeSessionService(catalog, createTracker, { warmUp });
// Lessons check signs with a 1.2s hold: at the Practice view's 400ms, a hand still forming the sign (or passing
// through a look-alike letter between letters) was accepted too early (user play-test, Nov 21, 2026).
const lessonPractice = createPracticeSessionService(catalog, createTracker, { holdDurationMs: 1200, warmUp });
// Progress is saved on this device only (handson.progress, no PII); a streak day ends at local midnight.
const progress = createProgressService(catalog, createLocalStorageProgressAdapter(), () => toLocalDate(new Date()));
const lessons = createLessonQuizService(catalog, Math.random, createJsonLessonContentRepository(), progress, () => performance.now());
const speedrun = createSpeedrunService(catalog, Math.random, createJsonLessonContentRepository(), () => performance.now(), progress);
const boss = createBossFightService(catalog, lessons, Math.random, createJsonLessonContentRepository(), () => performance.now(), progress);
const finale = createAlphabetFinaleService(catalog, () => performance.now(), progress);
const review = createDailyReviewService(catalog, Math.random, createJsonLessonContentRepository(), progress);
const params = new URLSearchParams(window.location.search);
const initialModuleSlug = params.get('module') ?? undefined;
const initialPracticeId = params.get('practice') ?? undefined;
// DEV-only reference pose recorder (live camera or a chosen file): needs both a development build and
// ?devRecord=1; never fixture data.
const devRecorder =
  recording
    ? {
        exporter: createJsonPoseExporter(),
        isRealCamera: () => !usingFixture,
        fileDetector: createMediaPipeStillFrameDetector(),
      }
    : undefined;

// Alphabet run (?alphabetRun=1): hosted for team testing (user decision Nov 21, 2026); never linked from the app.
// It uses the real camera in hosted builds; the test fixture stays DEV-only inside createTracker.
const AlphabetRunView = lazy(() => import('./adapters/primary/ui/AlphabetRunView'));
const alphabetRun = params.get('alphabetRun') === '1';
const themeStorage = createLocalStorageThemeAdapter();
if (alphabetRun) document.documentElement.dataset.theme = themeStorage.readTheme(); // the app shell sets it otherwise
// The run and the Alphabet Finale lock each letter in with a 2s hold (normal practice keeps the approved 400ms).
const runPractice = createPracticeSessionService(catalog, createTracker, { holdDurationMs: 2000, warmUp });

// Evaluation page (?evaluation=1): Pre/Post-Test and SUS for the user test; hosted, never linked, absent from reviewed-only
// builds (there the parameter is ignored). Answers stay in memory until exported as a CSV: no storage, no upload.
const EvaluationView = lazy(() => import('./adapters/primary/ui/EvaluationView'));
const evaluationPage = params.get('evaluation') === '1' && import.meta.env.VITE_REVIEWED_ONLY !== 'true';
if (evaluationPage) document.documentElement.dataset.theme = themeStorage.readTheme();
const evaluation = createEvaluationService(catalog, createJsonEvaluationContentRepository(), () => toLocalDate(new Date()));

// Offline use: production builds only (the DEV server has no /sw.js and must always serve fresh files).
if (import.meta.env.PROD) registerOfflineWorker();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      {/* A crash screen replaces a blank page; unmounting the views stops any running camera. */}
      <ErrorBoundary>
      {import.meta.env.DEV && <DevCrash />}
      {evaluationPage ? (
        <Suspense fallback={<p>Loading evaluation…</p>}>
          <EvaluationView evaluation={evaluation} />
        </Suspense>
      ) : alphabetRun ? (
        <Suspense fallback={<p>Loading alphabet run…</p>}>
          <AlphabetRunView catalog={catalog} practice={runPractice} cameraVideo={cameraVideo} />
        </Suspense>
      ) : (
        <App
          catalog={catalog}
          practice={practice}
          lessonPractice={lessonPractice}
          lessons={lessons}
          speedrun={speedrun}
          boss={boss}
          progress={progress}
          review={review}
          store={progress}
          finale={finale}
          finalePractice={runPractice}
          cameraVideo={cameraVideo}
          devRecorder={devRecorder}
          themeStorage={themeStorage}
          toneStorage={createLocalStorageToneAdapter()}
          welcomeStorage={createLocalStorageWelcomeAdapter()}
          initialModuleSlug={initialModuleSlug}
          initialPracticeId={initialPracticeId}
          startedOffline={servedFromCache()}
        />
      )}
      </ErrorBoundary>
    </StrictMode>,
  );
}
