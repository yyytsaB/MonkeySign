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
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { Theme, ThemeStoragePort } from '../../../ports/outbound/themeStoragePort';
import type { ToneStoragePort } from '../../../ports/outbound/toneStoragePort';
import type { DevRecorder } from './PoseRecorder';
import { SignCard } from './SignReference';
import { Check, CircleCheck, ClipboardCheck, Coins, Contrast, Flame, GraduationCap, Lock, Play, Star, Swords, Trophy } from 'lucide-react';
import type { WelcomeStoragePort } from '../../../ports/outbound/welcomeStoragePort';
import { welcomeLine, type WelcomeAnswers } from '../../../domain/welcome/welcome';
import { AppNav, type NavDestination } from './AppNav';
import { GamesPanel, LearningPath, ProgressRail, WelcomeBanner } from './HomeView';
import { Mascot } from './Mascot';
import { SettingsView } from './SettingsView';
import { WelcomeFlow } from './WelcomeFlow';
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
  /** The optional welcome answers (first-visit screens), on this device only. */
  welcomeStorage: WelcomeStoragePort;
  initialModuleSlug?: string;
  initialPracticeId?: string;
  /** This page came from the offline cache: there was no internet when it loaded. */
  startedOffline?: boolean;
}

const NO_REVIEWED = 'Reviewed teaching references are not available yet';

export function App({ catalog, practice, lessonPractice, lessons, speedrun, boss, progress, review, store, finale, finalePractice, cameraVideo, devRecorder, themeStorage, toneStorage, welcomeStorage, initialModuleSlug, initialPracticeId, startedOffline = false }: AppProps) {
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
  // Top-level pages from the navigation (Home holds the learning path; the others are their own pages).
  const [page, setPage] = useState<'HOME' | 'GAMES' | 'SETTINGS'>('HOME');
  const [welcome, setWelcome] = useState<WelcomeAnswers | null>(() => welcomeStorage.readWelcome());
  // First visit only: no answers saved, no progress yet, and not a direct link into a module.
  const [welcomeOpen, setWelcomeOpen] = useState(() => {
    if (welcome !== null || initialModuleSlug) return false;
    const s = progress.getSummary();
    return s.seen === 0 && s.bestStreak === 0 && s.barya === 0;
  });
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
  const storeChip = useRef<HTMLButtonElement | null>(null);
  const storeFrom = useRef<'CARD' | 'CHIP'>('CARD');
  // The Sign Dictionary was open: return focus to its button on the home page.
  const dictionaryButton = useRef<HTMLButtonElement | null>(null);
  const dictionaryOpener = useRef(false);
  // The nickname screen was open: return focus to the Nickname line's button.
  const nicknameButton = useRef<HTMLButtonElement | null>(null);
  const nicknameOpener = useRef(false);
  // The welcome screens were opened from Settings.
  const welcomeButton = useRef<HTMLButtonElement | null>(null);
  // A navigation click: focus goes to the new page's heading (or the main area).
  const navFocus = useRef(false);
  const mainRef = useRef<HTMLElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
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
  /** From the home page's store card, or from the Barya chip in the header (focus returns to whichever was used). */
  const openStore = (from: 'CARD' | 'CHIP' = 'CARD') => {
    storeOpener.current = true;
    storeFrom.current = from;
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
  /** From the lesson that finished the alphabet: the screen opens over Settings, where the Nickname line lives. */
  const chooseNicknameFromLesson = () => {
    lessonOpener.current = null;
    setLessonNumber(null);
    setSelectedSlug(null);
    setPage('SETTINGS');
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
  /** The module to continue: the first one with an open lesson not done yet (else the first module). */
  const currentModule = () =>
    modules.find((m) => lessons.listLessons(m.slug).some((l) => l.available && !l.completed))?.slug ?? modules[0]?.slug;
  const navigate = (to: NavDestination) => {
    setNicknameOpen(false);
    setDictionaryOpen(false);
    setDictionaryReturn(null);
    setFinaleOpen(false);
    setStoreOpen(false);
    setReviewOpen(false);
    setSpeedrunOpen(false);
    setPracticeId(null);
    setLessonNumber(null);
    setQuizOpen(false);
    setBossOpen(false);
    setSelectedSlug(null);
    practiceOpener.current = null;
    lessonOpener.current = null;
    quizOpener.current = false;
    bossOpener.current = false;
    speedrunOpener.current = false;
    reviewOpener.current = false;
    storeOpener.current = false;
    dictionaryOpener.current = false;
    nicknameOpener.current = false;
    finaleOpener.current = null;
    returnFocusTo.current = null;
    navFocus.current = true;
    setPage(to === 'GAMES' ? 'GAMES' : to === 'SETTINGS' ? 'SETTINGS' : 'HOME');
    const slug = currentModule();
    if (to === 'LESSONS' && slug) openModule(slug);
    else if (to === 'DAILY') openReview();
    else if (to === 'STORE') openStore();
    else return;
    navFocus.current = false;
  };
  /** A lesson node on the home path: opens its module and starts it (leaving the lesson shows the module page). */
  const startLessonFromPath = (slug: string, n: number) => {
    returnFocusTo.current = slug;
    lessonOpener.current = n;
    setSelectedSlug(slug);
    setLessonNumber(n);
  };
  const finishWelcome = (answers: WelcomeAnswers) => {
    welcomeStorage.writeWelcome(answers);
    setWelcome(answers);
    setWelcomeOpen(false);
    navFocus.current = true;
    setPage('HOME');
  };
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
    if (welcomeOpen) return; // the welcome screens move focus themselves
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
      (storeFrom.current === 'CHIP' ? storeChip : storeButton).current?.focus();
    } else if (navFocus.current) {
      navFocus.current = false;
      (pageHeading.current ?? mainRef.current)?.focus();
    } else if (page === 'HOME' && returnFocusTo.current) openButtons.current[returnFocusTo.current]?.focus();
    // Escape on the Games or Settings page goes back home (an open question answers Escape first).
    if (page !== 'HOME') {
      const onKey = (event: KeyboardEvent) => {
        if (event.key !== 'Escape' || document.querySelector('.confirm')) return;
        navFocus.current = true;
        setPage('HOME');
      };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
  }, [selectedSlug, practiceId, lessonNumber, quizOpen, speedrunOpen, bossOpen, reviewOpen, storeOpen, finaleOpen, dictionaryOpen, dictionaryReturn, nicknameOpen, page, welcomeOpen]);

  const summary = progress.getSummary();
  const nicknameLine =
    alphabetLetters.length > 0
      ? {
          name: progress.getNickname(),
          unlocked: lessons.alphabetLessonsDone(),
          onChoose: openNickname,
          buttonRef: nicknameButton,
          onRemove: () => {
            progress.removeNickname();
            setProgressVersion((v) => v + 1);
          },
        }
      : undefined;
  const focusMode = welcomeOpen || nicknameOpen || finaleOpen || reviewOpen || speedrunOpen || Boolean(practiceId) || Boolean(lessonNumber) || bossOpen || quizOpen;
  const navCurrent: NavDestination = storeOpen ? 'STORE' : dictionaryOpen || selected ? 'LESSONS' : page;
  const wide = !(welcomeOpen || nicknameOpen || dictionaryOpen || finaleOpen || storeOpen || reviewOpen || speedrunOpen || practiceId || lessonNumber || bossOpen || quizOpen);
  let view;
  if (welcomeOpen) {
    view = <WelcomeFlow initial={welcome} replay={welcome !== null} onDone={finishWelcome} />;
  } else if (nicknameOpen) {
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
        nickname={progress.getNickname()}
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
        modules={modules}
        onSwitch={openModule}
        onBack={backToModules}
        onPractice={openPractice}
        practiceButtonRef={(id, el) => void (practiceButtons.current[id] = el)}
      />
    );
  } else if (modules.length === 0) {
    view = <p>{NO_REVIEWED}</p>;
  } else if (page === 'SETTINGS') {
    view = (
      <SettingsView
        headingRef={pageHeading}
        classroom={tone === 'CLASSROOM'}
        onToggleClassroom={toggleTone}
        highContrast={theme === 'high-contrast'}
        onToggleContrast={toggleTheme}
        nickname={nicknameLine}
        onOpenWelcome={() => setWelcomeOpen(true)}
        welcomeButtonRef={welcomeButton}
        backup={progress}
        onRestored={() => setProgressVersion((v) => v + 1)}
        onClear={() => {
          progress.clearProgress();
          setProgressVersion((v) => v + 1);
        }}
        offlineReady={offline.ready}
      />
    );
  } else if (page === 'GAMES') {
    view = (
      <div className="games-page">
        <GamesPanel
          headingRef={pageHeading}
          speedrunAvailable={speedrunAvailable}
          onOpenSpeedrun={openSpeedrun}
          speedrunButtonRef={speedrunButton}
          finaleOpen={finaleAvailability === 'OPEN'}
          finaleDone={finaleRecord.done}
          finaleBest={finaleRecord.bestMs > 0 ? clockTime(finaleRecord.bestMs) : null}
          onOpenFinale={() => openFinale('GAMES')}
          finaleButtonRef={finaleGamesButton}
        />
        {!speedrunAvailable && finaleAvailability !== 'OPEN' && <p>No games in this version yet.</p>}
        {finaleAvailability === 'LOCKED' && (
          <p className="fine-print">
            <Lock aria-hidden="true" size={16} /> Alphabet Finale: beat both alphabet Boss Fights to unlock it.
          </p>
        )}
      </div>
    );
  } else {
    view = (
      <div className="dashboard">
        <WelcomeBanner nickname={progress.getNickname()} tone={tone} line={welcomeLine(welcome ?? { motivation: null, experience: null })} />
        <ProgressRail
          summary={summary}
          saved={progress.isSaved()}
          awayLine={lessons.mascotLine({ kind: 'AWAY' }, tone)}
          reviewAvailable={review.isDailyReviewAvailable()}
          onStartReview={openReview}
          reviewButtonRef={reviewButton}
          onOpenStore={openStore}
          storeButtonRef={storeButton}
        />
        <LearningPath
          modules={modules}
          lessonsOf={(slug) => lessons.listLessons(slug)}
          isCleared={(slug) => progress.isModuleCleared(slug)}
          onOpenModule={openModule}
          openButtonRef={(slug, el) => void (openButtons.current[slug] = el)}
          onStartLesson={startLessonFromPath}
          onOpenDictionary={openDictionary}
          dictionaryButtonRef={dictionaryButton}
          tone={tone}
        />
        {(speedrunAvailable || finaleAvailability === 'OPEN') && (
          <GamesPanel
            speedrunAvailable={speedrunAvailable}
            onOpenSpeedrun={openSpeedrun}
            speedrunButtonRef={speedrunButton}
            finaleOpen={finaleAvailability === 'OPEN'}
            finaleDone={finaleRecord.done}
            finaleBest={finaleRecord.bestMs > 0 ? clockTime(finaleRecord.bestMs) : null}
            onOpenFinale={() => openFinale('GAMES')}
            finaleButtonRef={finaleGamesButton}
          />
        )}
      </div>
    );
  }

  return (
    <>
      {welcomeOpen ? (
        // The welcome screens' plain header (the design): the name, and High contrast from the very first screen.
        <header className="app-header">
          <div className="brand">
            <Mascot pose="avatar" size={32} />
            <h1 className="brand-name">
              HandsOn<span className="visually-hidden"> — Learn Filipino Sign Language</span>
            </h1>
          </div>
          <div className="header-tools">
            <button type="button" aria-pressed={theme === 'high-contrast'} onClick={toggleTheme}>
              <Contrast aria-hidden="true" size={18} /> <span className="tool-label">High contrast</span>
            </button>
          </div>
        </header>
      ) : (
      <header className="app-header">
        <div className="brand">
          <Mascot pose="avatar" size={40} />
          <div>
            <p>Filipino Sign Language (FSL)</p>
            <h1>Learn Filipino Sign Language</h1>
          </div>
        </div>
        <div className="header-tools">
          {/* The design's stat corner. Hidden in lessons and games: nothing to leave them for. */}
          {!focusMode && (
            <>
              <span className="chip chip-streak" role="img" aria-label={`Streak: ${days(summary.streak)} · Best: ${summary.bestStreak}`}>
                <Flame aria-hidden="true" size={16} /> {summary.streak}
              </span>
              <button type="button" ref={storeChip} className="chip chip-barya" aria-label={`${summary.barya} Barya — open the Sari-Sari Store`} onClick={() => openStore('CHIP')}>
                <Coins aria-hidden="true" size={16} /> {summary.barya}
              </button>
              <span className="chip chip-mastered" role="img" aria-label={`Signs mastered: ${summary.mastered} of ${summary.total}`}>
                <CircleCheck aria-hidden="true" size={16} /> {summary.mastered}/{summary.total}
              </span>
              <span className="tools-divider" aria-hidden="true" />
            </>
          )}
          <button type="button" aria-pressed={tone === 'CLASSROOM'} onClick={toggleTone}>
            <GraduationCap aria-hidden="true" size={18} /> <span className="tool-label">Classroom Mode</span>
          </button>{' '}
          <button type="button" aria-pressed={theme === 'high-contrast'} onClick={toggleTheme}>
            <Contrast aria-hidden="true" size={18} /> <span className="tool-label">High contrast</span>
          </button>
        </div>
      </header>
      )}
      {offline.ready && !offline.online && <p className="offline-line">You are offline. Lessons and saved progress still work.</p>}
      <div className={`app-body${focusMode ? ' focus' : ''}${welcomeOpen ? ' is-welcome' : ''}`}>
        {!focusMode && <AppNav current={navCurrent} onNavigate={navigate} learner={progress.getNickname()} week={summary.week} />}
        <main ref={mainRef} tabIndex={-1} className={wide ? 'wide' : 'activity'}>
          {view}
        </main>
      </div>
    </>
  );
}

const clockTime = (ms: number) => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** One stop on a module's path: a round marker, then a card with its name, its state and its button. */
function PathStop({ state, icon, title, note, children }: { state: 'done' | 'open' | 'locked'; icon: React.ReactNode; title: string; note: string; children: React.ReactNode }) {
  return (
    <li className={`path-stop is-${state}`}>
      <span className="lesson-marker" aria-hidden="true">
        {icon}
      </span>
      <div className="stop-card">
        <div>
          <h4 className="stop-title">{title}</h4>
          <p className="stop-note">{note}</p>
        </div>
        {children}
      </div>
    </li>
  );
}

interface ModuleDetailProps {
  module: LessonModule;
  /** The learner's nickname (display form), for the greeting under the title. */
  nickname: string | null;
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
  /** Every module, for the switcher tabs. */
  modules: readonly LessonModule[];
  onSwitch: (slug: string) => void;
  onBack: () => void;
  onPractice: (signId: string) => void;
  practiceButtonRef: (signId: string, el: HTMLButtonElement | null) => void;
}

function ModuleDetail({ module, nickname, lessons, onStartLesson, lessonButtonRef, quizAvailable, onStartQuiz, quizButtonRef, bossAvailable, cleared, onStartBoss, bossButtonRef, finale, headingRef, modules, onSwitch, onBack, onPractice, practiceButtonRef }: ModuleDetailProps) {
  return (
    <section aria-labelledby="module-heading" className="module-page">
      <div className="module-intro">
        <Mascot pose="sign" size={64} />
        <div>
          <h2 id="module-heading" ref={headingRef} tabIndex={-1}>
            {module.titleEnglish}
          </h2>
          <p lang="fil">{module.titleFilipino}</p>
          <p>
            {lessons.some((l) => l.completed)
              ? `Let's pick up where you left off${nickname ? `, ${nickname}` : ''}.`
              : `Start with Lesson 1 when you are ready${nickname ? `, ${nickname}` : ''}.`}
          </p>
        </div>
        <button type="button" onClick={onBack}>
          Back to modules
        </button>
      </div>
      <nav aria-label="Switch module" className="module-tabs">
        <ul>
          {modules.map((m) => (
            <li key={m.slug}>
              <button type="button" aria-current={m.slug === module.slug ? 'page' : undefined} onClick={() => m.slug !== module.slug && onSwitch(m.slug)}>
                {m.titleEnglish}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {module.notes.length > 0 && (
        <div className="module-notes">
          {module.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
      {/* One path, as in the design: the lessons, then the module quiz, the Boss Fight and (alphabet) the Finale. */}
      <div className="panel module-lessons">
        <h3>Lessons</h3>
        <ol className="lesson-path">
          {lessons.map((l) => (
            <PathStop
              key={l.number}
              state={l.completed ? 'done' : l.available ? 'open' : 'locked'}
              icon={l.completed ? <Check size={22} /> : !l.available ? <Lock size={20} /> : l.bonus ? <Star size={22} /> : <Play size={22} />}
              title={l.bonus ? `Bonus · ${l.signCount} slang words to spell` : `Lesson ${l.number} · ${l.signCount} signs`}
              note={l.completed ? 'Done' : l.available ? 'Up next on your path' : `Locked — finish Lesson ${l.number - 1} first`}
            >
              <button
                type="button"
                className={l.available && !l.completed ? 'primary' : undefined}
                ref={(el) => lessonButtonRef(l.number, el)}
                disabled={!l.available}
                onClick={() => onStartLesson(l.number)}
              >
                {l.bonus ? 'Start Bonus round' : `Start Lesson ${l.number}`}
              </button>
            </PathStop>
          ))}
          <PathStop
            state={quizAvailable ? 'open' : 'locked'}
            icon={quizAvailable ? <ClipboardCheck size={22} /> : <Lock size={20} />}
            title="Module quiz"
            note={quizAvailable ? 'Up to 8 questions from the lessons you finished' : 'Locked — finish a lesson first'}
          >
            <button type="button" ref={quizButtonRef} disabled={!quizAvailable} onClick={onStartQuiz}>
              Start Module quiz
            </button>
          </PathStop>
          <PathStop
            state={cleared ? 'done' : bossAvailable ? 'open' : 'locked'}
            icon={cleared ? <Check size={22} /> : bossAvailable ? <Swords size={22} /> : <Lock size={20} />}
            title="Boss Fight"
            note={cleared ? 'Cleared — boss defeated' : bossAvailable ? 'Every sign of this module, one after another' : 'Locked — finish every lesson of this module first'}
          >
            <button type="button" ref={bossButtonRef} disabled={!bossAvailable} onClick={onStartBoss}>
              Start Boss Fight
            </button>
          </PathStop>
          {finale && (
            <PathStop
              state={finale.done ? 'done' : finale.availability === 'OPEN' ? 'open' : 'locked'}
              icon={finale.done ? <Check size={22} /> : finale.availability === 'OPEN' ? <Trophy size={22} /> : <Lock size={20} />}
              title="Alphabet Finale"
              note={
                finale.done
                  ? 'Completed — alphabet complete'
                  : finale.availability === 'LOCKED'
                    ? 'Locked — beat both alphabet Boss Fights to unlock'
                    : 'Sign all 26 letters in a row with the camera.'
              }
            >
              <button type="button" ref={finale.buttonRef} disabled={finale.availability !== 'OPEN'} onClick={finale.onStart}>
                Start Alphabet Finale
              </button>
            </PathStop>
          )}
        </ol>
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
