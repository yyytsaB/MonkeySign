import { lazy, Suspense, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { LessonModule } from '../../../domain/content/catalog.types';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import type { LessonQuizPort, LessonSummary } from '../../../ports/inbound/lessonQuizPort';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import type { SpeedrunPort } from '../../../ports/inbound/speedrunPort';
import type { BossFightPort } from '../../../ports/inbound/bossFightPort';
import type { ProgressPort } from '../../../ports/inbound/progressPort';
import type { DailyReviewPort } from '../../../ports/inbound/dailyReviewPort';
import type { StorePort } from '../../../ports/inbound/storePort';
import type { AlphabetFinalePort, FinaleAvailability } from '../../../ports/inbound/alphabetFinalePort';
import type { QuizSource } from './QuizView';
import type { ProgressSummary } from '../../../domain/progress/review';
import { DAILY_BARYA_CAP } from '../../../domain/progress/store';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { Theme, ThemeStoragePort } from '../../../ports/outbound/themeStoragePort';
import type { ToneStoragePort } from '../../../ports/outbound/toneStoragePort';
import type { DevRecorder } from './PoseRecorder';
import { SignCard } from './SignReference';
import { ProgressBackup } from './ProgressBackup';
import { useOfflineStatus } from './useOfflineStatus';
import type { DictionarySearch } from './SignDictionaryView';

// Practice code loads only when a learner opens practice; the MediaPipe SDK only on Enable camera.
const PracticeView = lazy(() => import('./PracticeView'));
const LessonView = lazy(() => import('./LessonView'));
const QuizView = lazy(() => import('./QuizView'));
const StoreView = lazy(() => import('./StoreView'));
const SpeedrunView = lazy(() => import('./SpeedrunView'));
const BossFightView = lazy(() => import('./BossFightView'));
const AlphabetFinaleView = lazy(() => import('./AlphabetFinaleView'));
const SignDictionaryView = lazy(() => import('./SignDictionaryView'));
const NicknameView = lazy(() => import('./NicknameView'));

export interface AppProps {
  catalog: CatalogQueryPort;
  practice: PracticeSessionPort;
  /** Camera checks inside lessons (a longer hold than the Practice view, so a passing hand does not count). */
  lessonPractice: PracticeSessionPort;
  lessons: LessonQuizPort;
  /** The 60-second fingerspelling Speedrun (a game on the home page). */
  speedrun: SpeedrunPort;
  /** The end-of-module Boss Fight (unlocks once every lesson of the module is done). */
  boss: BossFightPort;
  /** This device's saved progress (lesson unlocks, clears, streak, mastery). */
  progress: ProgressPort;
  /** The Daily Review of due and weak signs. */
  review: DailyReviewPort;
  /** The Sari-Sari Store (Barya, single-use items). */
  store: StorePort;
  /** The Alphabet Finale (A to Z with the camera; opens once every alphabet Boss Fight is won). */
  finale: AlphabetFinalePort;
  /** Camera checks in the Alphabet Finale (a 2 s lock-in hold). */
  finalePractice: PracticeSessionPort;
  /** Filled by the practice view with its live camera <video> for the camera adapter. */
  cameraVideo: RefObject<HTMLVideoElement | null>;
  /** DEV + ?devRecord=1 only. */
  devRecorder?: DevRecorder;
  themeStorage: ThemeStoragePort;
  /** Remembers Classroom Mode (the mascot's formal tone) on this device. */
  toneStorage: ToneStoragePort;
  initialModuleSlug?: string;
  initialPracticeId?: string;
  /** This page came from the offline cache: there was no internet when it loaded. */
  startedOffline?: boolean;
}

const NO_REVIEWED = 'Reviewed teaching references are not available yet';

export function App({ catalog, practice, lessonPractice, lessons, speedrun, boss, progress, review, store, finale, finalePractice, cameraVideo, devRecorder, themeStorage, toneStorage, initialModuleSlug, initialPracticeId, startedOffline = false }: AppProps) {
  const [theme, setTheme] = useState<Theme>(() => themeStorage.readTheme());
  const offline = useOfflineStatus(startedOffline);
  const [tone, setTone] = useState<MascotTone>(() => toneStorage.readTone());
  const modules = useMemo(() => catalog.loadFslCatalog().modules, [catalog]);
  const [selectedSlug, setSelectedSlug] = useState(() =>
    initialModuleSlug && catalog.getModuleBySlug(initialModuleSlug) ? initialModuleSlug : null,
  );
  const [practiceId, setPracticeId] = useState(() => (selectedSlug && initialPracticeId) || null);
  const [lessonNumber, setLessonNumber] = useState<number | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const [speedrunOpen, setSpeedrunOpen] = useState(false);
  const [bossOpen, setBossOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(false);
  const [finaleOpen, setFinaleOpen] = useState(false);
  const [dictionaryOpen, setDictionaryOpen] = useState(false);
  const [nicknameOpen, setNicknameOpen] = useState(false);
  // The search survives a sign's practice; `dictionaryReturn` is the sign whose Practice button left the dictionary.
  const [dictionarySearch, setDictionarySearch] = useState<DictionarySearch>({ query: '', moduleSlug: '' });
  const [dictionaryReturn, setDictionaryReturn] = useState<string | null>(null);
  // "Continue without the camera" in a lesson holds for this visit only (kept in memory, never stored).
  const [lessonCameraOff, setLessonCameraOff] = useState(false);
  // Bumped after Clear Device Progress so the home page re-reads the (now empty) progress.
  const [, setProgressVersion] = useState(0);
  const speedrunAvailable = useMemo(() => speedrun.isSpeedrunAvailable(), [speedrun]);
  const selected = modules.find((m) => m.slug === selectedSlug);
  // The nickname is spelled in FSL letters, so it exists only where the alphabet does (not in reviewed-only builds).
  const alphabetLetters = useMemo(() => modules.flatMap((m) => m.signs.filter((s) => s.category === 'ALPHABET')), [modules]);
  const practiceSign = selected?.signs.find((s) => s.id === practiceId);

  const detailHeading = useRef<HTMLHeadingElement>(null);
  const openButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const practiceButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const lessonButtons = useRef<Record<number, HTMLButtonElement | null>>({});
  const quizButton = useRef<HTMLButtonElement | null>(null);
  const speedrunButton = useRef<HTMLButtonElement | null>(null);
  const bossButton = useRef<HTMLButtonElement | null>(null);
  const reviewButton = useRef<HTMLButtonElement | null>(null);
  // The Daily Review was open: return focus to Start Daily Review.
  const reviewOpener = useRef(false);
  const storeButton = useRef<HTMLButtonElement | null>(null);
  // The Sign Dictionary was open: return focus to its button on the home page.
  const dictionaryButton = useRef<HTMLButtonElement | null>(null);
  const dictionaryOpener = useRef(false);
  // The nickname screen was open: return focus to the Nickname line's button.
  const nicknameButton = useRef<HTMLButtonElement | null>(null);
  const nicknameOpener = useRef(false);
  // The Alphabet Finale opens from an alphabet module page or the Games panel: focus returns to the button used.
  const finaleModuleButton = useRef<HTMLButtonElement | null>(null);
  const finaleGamesButton = useRef<HTMLButtonElement | null>(null);
  const finaleOpener = useRef<'MODULE' | 'GAMES' | null>(null);
  // The store was open: return focus to Open Sari-Sari Store.
  const storeOpener = useRef(false);
  // The Boss Fight was open: return focus to Start Boss Fight.
  const bossOpener = useRef(false);
  // The Speedrun was open: return focus to its button on the home page.
  const speedrunOpener = useRef(false);
  // The quiz was open: return focus to Start Module quiz (unless Review chose a sign's card).
  const quizOpener = useRef(false);
  // A direct ?module= link has no clicked button, so return focus to that module's button.
  const returnFocusTo = useRef<string | null>(selectedSlug);
  // Sign whose Practice button opened the current practice; null for direct links.
  const practiceOpener = useRef<string | null>(null);
  // Lesson whose Start button opened the current lesson.
  const lessonOpener = useRef<number | null>(null);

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
  const openLesson = (n: number) => {
    lessonOpener.current = n;
    setLessonNumber(n);
  };
  const closeLesson = () => setLessonNumber(null);
  const openQuiz = () => {
    quizOpener.current = true;
    setQuizOpen(true);
  };
  const closeQuiz = () => setQuizOpen(false);
  const openBoss = () => {
    bossOpener.current = true;
    setBossOpen(true);
  };
  const closeBoss = () => setBossOpen(false);
  const openSpeedrun = () => {
    speedrunOpener.current = true;
    setSpeedrunOpen(true);
  };
  const closeSpeedrun = () => setSpeedrunOpen(false);
  const openReview = () => {
    reviewOpener.current = true;
    setReviewOpen(true);
  };
  const closeReview = () => setReviewOpen(false);
  const openStore = () => {
    storeOpener.current = true;
    setStoreOpen(true);
  };
  const closeStore = () => setStoreOpen(false);
  const openFinale = (from: 'MODULE' | 'GAMES') => {
    finaleOpener.current = from;
    setFinaleOpen(true);
  };
  const closeFinale = () => setFinaleOpen(false);
  const openDictionary = () => {
    dictionaryOpener.current = true;
    setDictionaryReturn(null);
    setDictionaryOpen(true);
  };
  const closeDictionary = () => setDictionaryOpen(false);
  const openNickname = () => {
    nicknameOpener.current = true;
    setNicknameOpen(true);
  };
  /** From the summary of the lesson that finished the alphabet: the screen opens over the home page. */
  const chooseNicknameFromLesson = () => {
    lessonOpener.current = null;
    setLessonNumber(null);
    setSelectedSlug(null);
    openNickname();
  };
  const closeNickname = () => setNicknameOpen(false);
  const saveNickname = (letters: string) => {
    progress.setNickname(letters);
    setNicknameOpen(false);
  };
  /** A result's Practice: the sign's own practice page; leaving it comes back to the dictionary (see the focus effect). */
  const practiseFromDictionary = (moduleSlug: string, signId: string) => {
    setDictionaryReturn(signId);
    setDictionaryOpen(false);
    setSelectedSlug(moduleSlug);
    setPracticeId(signId);
  };
  const finaleAvailability = finale.availability();
  const finaleRecord = finale.record();
  const quizSource = useMemo<QuizSource | null>(
    () =>
      selectedSlug
        ? { start: () => lessons.startQuiz(selectedSlug), answer: (id, byCamera) => lessons.answerQuiz(id, byCamera), next: () => lessons.continueQuiz() }
        : null,
    [lessons, selectedSlug],
  );
  const reviewSource = useMemo<QuizSource>(
    () => ({
      start: () => review.startDailyReview(),
      answer: (id, byCamera) => review.answerDailyReview(id, byCamera),
      next: () => review.continueDailyReview(),
    }),
    [review],
  );
  /** Leaves the quiz for a missed sign's card: focus lands on its Practice button. */
  const reviewSign = (signId: string) => {
    practiceOpener.current = signId;
    setQuizOpen(false);
  };
  const toggleTheme = () => {
    const next: Theme = theme === 'high-contrast' ? 'standard' : 'high-contrast';
    setTheme(next);
    themeStorage.writeTheme(next);
  };
  const toggleTone = () => {
    const next: MascotTone = tone === 'CLASSROOM' ? 'PINOY' : 'CLASSROOM';
    setTone(next);
    toneStorage.writeTone(next);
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
    if (speedrunOpen || reviewOpen || storeOpen || finaleOpen || dictionaryOpen || nicknameOpen) {
      const onKey = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;
        setNicknameOpen(false);
        setFinaleOpen(false);
        setDictionaryOpen(false);
        setSpeedrunOpen(false);
        setReviewOpen(false);
        setStoreOpen(false);
      };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    if (practiceId || lessonNumber || quizOpen || bossOpen) {
      const close = practiceId
        ? () => setPracticeId(null)
        : lessonNumber
          ? () => setLessonNumber(null)
          : quizOpen
            ? () => setQuizOpen(false)
            : () => setBossOpen(false);
      const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    // Practice opened from the Sign Dictionary goes back to it (same search; focus on that sign's Practice button).
    if (selectedSlug && dictionaryReturn) {
      setSelectedSlug(null);
      setDictionaryOpen(true);
      return;
    }
    if (selectedSlug) {
      const opener = practiceOpener.current;
      const lesson = lessonOpener.current;
      const fromQuiz = quizOpener.current;
      const fromBoss = bossOpener.current;
      const fromFinale = finaleOpener.current === 'MODULE';
      if (fromFinale) finaleOpener.current = null;
      bossOpener.current = false;
      practiceOpener.current = null;
      lessonOpener.current = null;
      quizOpener.current = false;
      const target = opener
        ? practiceButtons.current[opener]
        : lesson
          ? lessonButtons.current[lesson]
          : fromQuiz
            ? quizButton.current
            : fromBoss
              ? bossButton.current
              : fromFinale
                ? finaleModuleButton.current
                : detailHeading.current;
      target?.focus();
      const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setSelectedSlug(null);
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    if (nicknameOpener.current) {
      nicknameOpener.current = false;
      nicknameButton.current?.focus();
    } else if (dictionaryOpener.current) {
      dictionaryOpener.current = false;
      setDictionaryReturn(null);
      dictionaryButton.current?.focus();
    } else if (finaleOpener.current === 'GAMES') {
      finaleOpener.current = null;
      finaleGamesButton.current?.focus();
    } else if (speedrunOpener.current) {
      speedrunOpener.current = false;
      speedrunButton.current?.focus();
    } else if (reviewOpener.current) {
      reviewOpener.current = false;
      reviewButton.current?.focus();
    } else if (storeOpener.current) {
      storeOpener.current = false;
      storeButton.current?.focus();
    } else if (returnFocusTo.current) openButtons.current[returnFocusTo.current]?.focus();
  }, [selectedSlug, practiceId, lessonNumber, quizOpen, speedrunOpen, bossOpen, reviewOpen, storeOpen, finaleOpen, dictionaryOpen, dictionaryReturn, nicknameOpen]);

  const wide = !(nicknameOpen || dictionaryOpen || finaleOpen || storeOpen || reviewOpen || speedrunOpen || practiceId || lessonNumber || bossOpen || quizOpen);
  let view;
  if (nicknameOpen) {
    view = (
      <Suspense fallback={<p>Loading the nickname screen…</p>}>
        <NicknameView letters={alphabetLetters} practice={lessonPractice} cameraVideo={cameraVideo} onSave={saveNickname} onBack={closeNickname} />
      </Suspense>
    );
  } else if (dictionaryOpen) {
    view = (
      <Suspense fallback={<p>Loading the Sign Dictionary…</p>}>
        <SignDictionaryView
          catalog={catalog}
          search={dictionarySearch}
          onSearchChange={setDictionarySearch}
          onPractice={practiseFromDictionary}
          returnTo={dictionaryReturn}
          onBack={closeDictionary}
        />
      </Suspense>
    );
  } else if (finaleOpen) {
    view = (
      <Suspense fallback={<p>Loading Alphabet Finale…</p>}>
        <AlphabetFinaleView finale={finale} practice={finalePractice} cameraVideo={cameraVideo} onBack={closeFinale} />
      </Suspense>
    );
  } else if (storeOpen) {
    view = (
      <Suspense fallback={<p>Loading the store…</p>}>
        <StoreView store={store} onBack={closeStore} />
      </Suspense>
    );
  } else if (reviewOpen) {
    view = (
      <Suspense fallback={<p>Loading Daily Review…</p>}>
        <QuizView
          source={reviewSource}
          title="Daily Review"
          unavailableText="Nothing to review yet: finish a lesson first."
          backLabel="Back to home"
          retryLabel="Review again"
          resultLabel="prototype review, not a verified FSL result"
          practice={lessonPractice}
          cameraVideo={cameraVideo}
          tone={tone}
          onBack={closeReview}
          camera={{ off: lessonCameraOff, onOffChange: setLessonCameraOff }}
        />
      </Suspense>
    );
  } else if (speedrunOpen) {
    view = (
      <Suspense fallback={<p>Loading Speedrun…</p>}>
        <SpeedrunView speedrun={speedrun} practice={lessonPractice} cameraVideo={cameraVideo} onBack={closeSpeedrun} />
      </Suspense>
    );
  } else if (selected && practiceId) {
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
  } else if (selected && lessonNumber) {
    view = (
      <Suspense fallback={<p>Loading lesson…</p>}>
        <LessonView
          lessons={lessons}
          practice={lessonPractice}
          cameraVideo={cameraVideo}
          tone={tone}
          module={selected}
          lessonNumber={lessonNumber}
          cameraOff={lessonCameraOff}
          onCameraOffChange={setLessonCameraOff}
          onBack={closeLesson}
          onChooseNickname={alphabetLetters.length > 0 ? chooseNicknameFromLesson : undefined}
        />
      </Suspense>
    );
  } else if (selected && bossOpen) {
    view = (
      <Suspense fallback={<p>Loading Boss Fight…</p>}>
        <BossFightView boss={boss} practice={lessonPractice} cameraVideo={cameraVideo} module={selected} tone={tone} onBack={closeBoss} />
      </Suspense>
    );
  } else if (selected && quizOpen && quizSource) {
    view = (
      <Suspense fallback={<p>Loading quiz…</p>}>
        <QuizView
          source={quizSource}
          title={`Module quiz — ${selected.titleEnglish}`}
          unavailableText="Finish a lesson of this module first."
          backLabel="Back to lessons"
          retryLabel="Retry quiz"
          resultLabel="prototype quiz, not a verified FSL result"
          practice={lessonPractice}
          cameraVideo={cameraVideo}
          tone={tone}
          onBack={closeQuiz}
          onReview={reviewSign}
        />
      </Suspense>
    );
  } else if (selected) {
    view = (
      <ModuleDetail
        module={selected}
        lessons={lessons.listLessons(selected.slug)}
        quizAvailable={lessons.isQuizAvailable(selected.slug)}
        onStartQuiz={openQuiz}
        quizButtonRef={quizButton}
        bossAvailable={boss.isBossFightAvailable(selected.slug)}
        cleared={progress.isModuleCleared(selected.slug)}
        onStartBoss={openBoss}
        bossButtonRef={bossButton}
        finale={
          selected.signs.some((s) => s.category === 'ALPHABET') && finaleAvailability !== 'HIDDEN'
            ? { availability: finaleAvailability, done: finaleRecord.done, onStart: () => openFinale('MODULE'), buttonRef: finaleModuleButton }
            : undefined
        }
        onStartLesson={openLesson}
        lessonButtonRef={(n, el) => void (lessonButtons.current[n] = el)}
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
      <div className="dashboard">
      <ProgressSummaryView
        summary={progress.getSummary()}
        saved={progress.isSaved()}
        awayLine={lessons.mascotLine({ kind: 'AWAY' }, tone)}
        reviewAvailable={review.isDailyReviewAvailable()}
        onStartReview={openReview}
        reviewButtonRef={reviewButton}
        onOpenStore={openStore}
        storeButtonRef={storeButton}
        onClear={() => {
          progress.clearProgress();
          setProgressVersion((v) => v + 1);
        }}
        backup={progress}
        onRestored={() => setProgressVersion((v) => v + 1)}
        offlineReady={offline.ready}
        nickname={
          alphabetLetters.length > 0
            ? {
                name: progress.getNickname(),
                unlocked: lessons.alphabetLessonsDone(),
                tone,
                onChoose: openNickname,
                buttonRef: nicknameButton,
                onRemove: () => {
                  progress.removeNickname();
                  setProgressVersion((v) => v + 1);
                },
              }
            : undefined
        }
      />
      <section aria-labelledby="modules-heading" className="panel dashboard-modules">
        <h2 id="modules-heading">Modules</h2>
        <p>
          <button type="button" ref={dictionaryButton} onClick={openDictionary}>
            Sign Dictionary
          </button>{' '}
          Look up any sign by its Filipino or English word.
        </p>
        <ul className="card-grid">
          {modules.map((m) => {
            const path = lessons.listLessons(m.slug).filter((l) => !l.bonus);
            const done = path.filter((l) => l.completed).length;
            return (
              <li key={m.slug} className="card">
                <h3>{m.titleEnglish}</h3>
                <p lang="fil">{m.titleFilipino}</p>
                <p>
                  Lessons done: {done} of {path.length}
                  {progress.isModuleCleared(m.slug) && <span> · Cleared</span>}
                </p>
                <progress aria-label={`${m.titleEnglish} lessons done`} value={done} max={Math.max(1, path.length)} />
                <button type="button" ref={(el) => void (openButtons.current[m.slug] = el)} onClick={() => openModule(m.slug)}>
                  Open {m.titleEnglish}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {(speedrunAvailable || finaleAvailability === 'OPEN') && (
        <section aria-labelledby="games-heading" className="panel dashboard-games">
          <h2 id="games-heading">Games</h2>
          {speedrunAvailable && (
            <>
              <p>Fingerspell as many letters as you can in 60 seconds, with picture tiles or the camera.</p>
              <button type="button" ref={speedrunButton} onClick={openSpeedrun}>
                Open Fingerspell Speedrun
              </button>
            </>
          )}
          {finaleAvailability === 'OPEN' && (
            <>
              <p>
                Alphabet Finale — sign all 26 letters in a row with the camera.
                {finaleRecord.done ? ' Alphabet complete.' : ''}
                {finaleRecord.bestMs > 0 ? ` Best time with no cue cards: ${clockTime(finaleRecord.bestMs)}.` : ''}
              </p>
              <button type="button" ref={finaleGamesButton} onClick={() => openFinale('GAMES')}>
                Open Alphabet Finale
              </button>
            </>
          )}
        </section>
      )}
      </div>
    );
  }

  return (
    <>
      <header className="app-header">
        <div>
          <p>Filipino Sign Language (FSL)</p>
          <h1>Learn Filipino Sign Language</h1>
        </div>
        <div>
          <button type="button" aria-pressed={tone === 'CLASSROOM'} onClick={toggleTone}>
            Classroom Mode
          </button>{' '}
          <button type="button" aria-pressed={theme === 'high-contrast'} onClick={toggleTheme}>
            High contrast
          </button>
        </div>
      </header>
      {offline.ready && !offline.online && <p className="offline-line">You are offline. Lessons and saved progress still work.</p>}
      <main className={wide ? 'wide' : 'activity'}>{view}</main>
    </>
  );
}

const clockTime = (ms: number) => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** This device's progress: streak, mastery and due counts, the bored mascot after days away, and where it is kept. */
interface ProgressSummaryProps {
  summary: ProgressSummary;
  saved: boolean;
  awayLine: string;
  reviewAvailable: boolean;
  onStartReview: () => void;
  reviewButtonRef: React.RefObject<HTMLButtonElement | null>;
  onOpenStore: () => void;
  storeButtonRef: React.RefObject<HTMLButtonElement | null>;
  onClear: () => void;
  /** Download my progress / Restore progress. */
  backup: ProgressPort;
  onRestored: () => void;
  /** The site now opens on this device without internet. */
  offlineReady: boolean;
  /** The optional nickname line (absent where there is no alphabet to spell it with). */
  nickname?: NicknameLine;
}

interface NicknameLine {
  /** Display form ("Anna"), or null when none is set. */
  name: string | null;
  /** Every alphabet lesson is done. */
  unlocked: boolean;
  tone: MascotTone;
  onChoose: () => void;
  /** Choose a nickname / Change: focus returns here from the screen. */
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  onRemove: () => void;
}

function ProgressSummaryView({ summary, saved, awayLine, reviewAvailable, onStartReview, reviewButtonRef, onOpenStore, storeButtonRef, onClear, backup, onRestored, offlineReady, nickname }: ProgressSummaryProps) {
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState(false);
  const clearButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  // Focus moves to Cancel when the confirm step opens, and back to the Clear button when it closes.
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
    else if (wasConfirming.current) clearButton.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  // Escape answers the question like Cancel, and only while it is open.
  useEffect(() => {
    if (!confirming) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setConfirming(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [confirming]);
  const done = (didClear: boolean) => {
    if (didClear) onClear();
    setCleared(didClear);
    setConfirming(false);
  };
  return (
    <section aria-labelledby="progress-heading" className="panel dashboard-progress">
      <h2 id="progress-heading">Your progress</h2>
      {nickname?.name && <p>{nickname.tone === 'CLASSROOM' ? `Welcome back, ${nickname.name}.` : `Kumusta, ${nickname.name}!`}</p>}
      {summary.bored && <p>Mascot: {awayLine}</p>}
      <div className="stat-grid">
      <p className="stat">
        Streak: {days(summary.streak)} · Best: {summary.bestStreak}
      </p>
      <p className="stat">
        Signs mastered: {summary.mastered} of {summary.total} · Due for review today: {summary.due}{' '}
        <button type="button" ref={reviewButtonRef} disabled={!reviewAvailable} onClick={onStartReview}>
          Start Daily Review
        </button>
        {!reviewAvailable && <span> Nothing to review yet — finish a lesson first</span>}
      </p>
      <p className="stat">
        Barya: {summary.barya} (play coins, no real money){summary.brownoutPasses > 0 ? ` · Brownout Passes: ${summary.brownoutPasses}` : ''} · Earned today: {summary.baryaToday} of {DAILY_BARYA_CAP}{' '}
        <button type="button" ref={storeButtonRef} onClick={onOpenStore}>
          Open Sari-Sari Store
        </button>
      </p>
      </div>
      <p>
        {saved
          ? 'Progress is saved in this browser on this device only. Nothing about you is collected. Download it to move it to another device.'
          : "This browser can't save progress: it lasts until you close this page."}
      </p>
      {nickname && <NicknameLineView line={nickname} />}
      {offlineReady && <p>This site now works offline on this device.</p>}
      <ProgressBackup progress={backup} onRestored={onRestored} />
      {confirming ? (
        <div role="group" aria-labelledby="clear-warning">
          <p id="clear-warning">This deletes this device's HandsOn progress, including your nickname. Theme and Classroom Mode stay.</p>
          <button type="button" onClick={() => done(true)}>
            Yes, clear it
          </button>{' '}
          <button type="button" ref={cancelButton} onClick={() => done(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <p>
          <button type="button" ref={clearButton} onClick={() => setConfirming(true)}>
            Clear Device Progress
          </button>{' '}
          <span role="status">{cleared ? 'Progress cleared on this device' : ''}</span>
        </p>
      )}
    </section>
  );
}

/** "Nickname: none — Choose a nickname", or "Nickname: Anna — Change · Remove" (Remove asks first). */
function NicknameLineView({ line }: { line: NicknameLine }) {
  const [removing, setRemoving] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  // Focus: Cancel when the question opens; back to Remove on Cancel, or to Choose a nickname once removed.
  const asked = useRef(false);
  useEffect(() => {
    if (removing) cancelButton.current?.focus();
    else if (asked.current) (removeButton.current ?? line.buttonRef.current)?.focus();
    asked.current = removing;
  }, [removing, line.buttonRef]);
  // Escape answers the question like Cancel, and only while it is open.
  useEffect(() => {
    if (!removing) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setRemoving(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [removing]);
  if (!line.unlocked) return <p>Nickname: finish the alphabet lessons (A–M and N–Z) to sign your nickname.</p>;
  if (removing)
    return (
      <div role="group" aria-labelledby="nickname-remove-question">
        <p id="nickname-remove-question">Remove your nickname from this device?</p>
        <button
          type="button"
          onClick={() => {
            line.onRemove();
            setRemoving(false);
          }}
        >
          Yes, remove it
        </button>{' '}
        <button type="button" ref={cancelButton} onClick={() => setRemoving(false)}>
          Cancel
        </button>
      </div>
    );
  return line.name ? (
    <p>
      Nickname: {line.name} —{' '}
      <button type="button" ref={line.buttonRef} onClick={line.onChoose}>
        Change
      </button>{' '}
      <button type="button" ref={removeButton} onClick={() => setRemoving(true)}>
        Remove
      </button>
    </p>
  ) : (
    <p>
      Nickname: none —{' '}
      <button type="button" ref={line.buttonRef} onClick={line.onChoose}>
        Choose a nickname
      </button>
    </p>
  );
}

interface ModuleDetailProps {
  module: LessonModule;
  lessons: readonly LessonSummary[];
  onStartLesson: (lessonNumber: number) => void;
  lessonButtonRef: (lessonNumber: number, el: HTMLButtonElement | null) => void;
  quizAvailable: boolean;
  onStartQuiz: () => void;
  quizButtonRef: React.RefObject<HTMLButtonElement | null>;
  bossAvailable: boolean;
  /** The Boss Fight was won on this device. */
  cleared: boolean;
  onStartBoss: () => void;
  bossButtonRef: React.RefObject<HTMLButtonElement | null>;
  /** Alphabet modules only: the Alphabet Finale step after the Boss Fight. */
  finale?: { availability: FinaleAvailability; done: boolean; onStart: () => void; buttonRef: React.RefObject<HTMLButtonElement | null> };
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onPractice: (signId: string) => void;
  practiceButtonRef: (signId: string, el: HTMLButtonElement | null) => void;
}

function ModuleDetail({ module, lessons, onStartLesson, lessonButtonRef, quizAvailable, onStartQuiz, quizButtonRef, bossAvailable, cleared, onStartBoss, bossButtonRef, finale, headingRef, onBack, onPractice, practiceButtonRef }: ModuleDetailProps) {
  return (
    <section aria-labelledby="module-heading" className="module-page">
      <div className="module-intro">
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
      </div>
      <div className="panel module-lessons">
      <h3>Lessons</h3>
      <ol className="lesson-path">
        {lessons.map((l) => (
          <li key={l.number}>
            <span>{l.bonus ? `Bonus · ${l.signCount} slang words to spell` : `Lesson ${l.number} · ${l.signCount} signs`}</span>{' '}
            <button
              type="button"
              ref={(el) => lessonButtonRef(l.number, el)}
              disabled={!l.available}
              onClick={() => onStartLesson(l.number)}
            >
              {l.bonus ? 'Start Bonus round' : `Start Lesson ${l.number}`}
            </button>{' '}
            {l.completed && <span>Done</span>}
            {!l.available && <span>Locked — finish Lesson {l.number - 1} first</span>}
          </li>
        ))}
      </ol>
      </div>
      <div className="module-side">
      <div className="panel">
      <h3>Module quiz</h3>
      <p>
        <button type="button" ref={quizButtonRef} disabled={!quizAvailable} onClick={onStartQuiz}>
          Start Module quiz
        </button>{' '}
        {!quizAvailable && <span>Locked — finish a lesson first</span>}
      </p>
      </div>
      <div className="panel">
      <h3>Boss Fight</h3>
      <p>
        <button type="button" ref={bossButtonRef} disabled={!bossAvailable} onClick={onStartBoss}>
          Start Boss Fight
        </button>{' '}
        {!bossAvailable && <span>Locked — finish every lesson of this module first</span>}
        {cleared && <span>Cleared — boss defeated</span>}
      </p>
      </div>
      {finale && (
        <div className="panel">
          <h3>Alphabet Finale</h3>
          <p>Sign all 26 letters in a row with the camera.</p>
          <p>
            <button type="button" ref={finale.buttonRef} disabled={finale.availability !== 'OPEN'} onClick={finale.onStart}>
              Start Alphabet Finale
            </button>{' '}
            {finale.availability === 'LOCKED' && <span>Locked — beat both alphabet Boss Fights to unlock</span>}
            {finale.done && <span>Completed — alphabet complete</span>}
          </p>
        </div>
      )}
      </div>
      <div className="module-signs">
      <h3>All signs</h3>
      <div className="sign-grid">
      {module.signs.map((sign) => (
        <SignCard
          key={sign.id}
          sign={sign}
          onPractice={() => onPractice(sign.id)}
          practiceButtonRef={(el) => practiceButtonRef(sign.id, el)}
        />
      ))}
      </div>
      </div>
    </section>
  );
}
