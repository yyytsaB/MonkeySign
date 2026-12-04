import { lazy, Suspense, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import type { LessonQuizPort } from '../../../ports/inbound/lessonQuizPort';
import type { PracticeSessionPort } from '../../../ports/inbound/practiceSessionPort';
import type { SpeedrunPort } from '../../../ports/inbound/speedrunPort';
import type { BossFightPort } from '../../../ports/inbound/bossFightPort';
import type { ProgressPort } from '../../../ports/inbound/progressPort';
import type { DailyReviewPort } from '../../../ports/inbound/dailyReviewPort';
import type { StorePort } from '../../../ports/inbound/storePort';
import type { AlphabetFinalePort } from '../../../ports/inbound/alphabetFinalePort';
import type { QuizSource } from './QuizView';
import type { MascotTone } from '../../../domain/lesson/mascotLines';
import type { Theme, ThemeStoragePort } from '../../../ports/outbound/themeStoragePort';
import type { ToneStoragePort } from '../../../ports/outbound/toneStoragePort';
import type { DevRecorder } from './PoseRecorder';
import { Award, CircleCheck, Coins, Contrast, Flame, GraduationCap } from 'lucide-react';
import type { WelcomeStoragePort } from '../../../ports/outbound/welcomeStoragePort';
import { welcomeLine, type WelcomeAnswers } from '../../../domain/welcome/welcome';
import { newlyEarnedAchievements, type AchievementProgress } from '../../../domain/progress/achievements';
import { AppNav, type NavDestination } from './AppNav';
import { BadgeArt } from './BadgeArt';
import { MilestoneSpotlight } from './MilestoneSpotlight';
import { GamesPanel, LearningPath, nextLesson, ProgressRail, WelcomeBanner } from './HomeView';
import { ModuleDetail } from './ModuleView';
import { Loading, Mascot } from './Mascot';
import { StreakIgnition } from './StreakIgnition';
import { StreakLost } from './StreakLost';
import { CoinFlight, TickingCount } from './CoinFlight';
import { usePrefersReducedMotion } from './useReducedMotion';
import { ShellSettings } from './ShellSettings';
import { SettingsView } from './SettingsView';
import { WelcomeFlow } from './WelcomeFlow';
import { useOfflineStatus } from './useOfflineStatus';
import type { DictionarySearch } from './SignDictionaryView';
import { nextStageName } from './lessonFlow';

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
const AchievementsView = lazy(() => import('./AchievementsView'));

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
  const [page, setPage] = useState<'HOME' | 'GAMES' | 'SETTINGS' | 'PROFILE'>('HOME');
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
  // The path's "Jump to current lesson", for the home hero's link beside its button.
  const jumpToCurrent = useRef<(() => void) | null>(null);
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
  // The Alphabet Finale opens from its stop on the home path or the Games panel: focus returns to the button used.
  const finalePathButton = useRef<HTMLButtonElement | null>(null);
  const finaleGamesButton = useRef<HTMLButtonElement | null>(null);
  const finaleOpener = useRef<'PATH' | 'GAMES' | null>(null);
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
  /** Counts lessons opened, so the lesson just finished can start again at its next stage. */
  const [lessonRuns, setLessonRuns] = useState(0);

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
  // A lesson just finished: Mon beside the trail does a double hop on the next path he appears on (Dec 1 motion pass).
  const [celebrate, setCelebrate] = useState(false);
  // The lesson that opens a module's Boss Fight plays its unlock show once, on that module's page (the animation pass,
  // Dec 1): whether the fight was open is noted when a lesson starts. Kept in memory only.
  const bossWasOpen = useRef(true);
  const [bossUnlock, setBossUnlock] = useState<string | null>(null);
  const openLesson = (n: number) => {
    setLessonRuns((r) => r + 1); // a fresh run, even of the lesson just finished (its next stage)
    lessonOpener.current = n;
    bossWasOpen.current = selectedSlug === null || boss.isBossFightAvailable(selectedSlug);
    setCelebrate(false);
    setLessonNumber(n);
  };
  const lessonFinished = (slug: string) => {
    setCelebrate(true);
    if (bossWasOpen.current || !boss.isBossFightAvailable(slug)) return;
    bossWasOpen.current = true;
    setBossUnlock(slug);
  };
  const closeLesson = () => setLessonNumber(null);
  const openQuiz = () => {
    quizOpener.current = true;
    setQuizOpen(true);
  };
  const closeQuiz = () => setQuizOpen(false);
  // Whether the module was cleared before this fight: its first win gets the milestone spotlight.
  const bossFirstClear = useRef(false);
  const openBoss = () => {
    bossOpener.current = true;
    bossFirstClear.current = selectedSlug !== null && !progress.isModuleCleared(selectedSlug);
    // Gone straight from the last lesson into the fight (Go to Boss Fight): its unlock show has nothing left to reveal.
    setBossUnlock((pending) => (pending === selectedSlug ? null : pending));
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
  const openFinale = (from: 'PATH' | 'GAMES') => {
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
  // The Alphabet Finale's unlock show (the animation pass, Dec 1): it opened while an activity was open (the second
  // alphabet Boss Fight won); played once on the home path. Kept in memory only.
  const [finaleUnlock, setFinaleUnlock] = useState(false);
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
    setPage(to === 'GAMES' ? 'GAMES' : to === 'SETTINGS' ? 'SETTINGS' : to === 'PROFILE' ? 'PROFILE' : 'HOME');
    const slug = currentModule();
    if (to === 'LESSONS' && slug) openModule(slug);
    else if (to === 'DAILY') openReview();
    else if (to === 'STORE') openStore();
    else return;
    navFocus.current = false;
  };
  const goHome = () => {
    setWelcomeOpen(false);
    navigate('HOME');
  };
  /** A lesson node on the home path: opens its module and starts it (leaving the lesson shows the module page). */
  const startLessonFromPath = (slug: string, n: number) => {
    returnFocusTo.current = slug;
    lessonOpener.current = n;
    bossWasOpen.current = boss.isBossFightAvailable(slug);
    setCelebrate(false);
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
    } else if (finaleOpener.current) {
      const from = finaleOpener.current;
      finaleOpener.current = null;
      (from === 'GAMES' ? finaleGamesButton : finalePathButton).current?.focus();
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
        if (event.key !== 'Escape' || document.querySelector('.confirm, .danger-card.is-confirming')) return;
        navFocus.current = true;
        setPage('HOME');
      };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
  }, [selectedSlug, practiceId, lessonNumber, quizOpen, speedrunOpen, bossOpen, reviewOpen, storeOpen, finaleOpen, dictionaryOpen, dictionaryReturn, nicknameOpen, page, welcomeOpen]);

  const summary = progress.getSummary();
  const achievements = progress.getAchievements();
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
  // What changed while an activity was open, seen on the way back to a page with the header (the animation pass,
  // Dec 1). A restored or cleared record is a new starting point, not something to celebrate (see `rebase`).
  const snapshot = (
    s: { streak: number; activeToday: boolean; barya: number },
    open: boolean,
    earned: readonly AchievementProgress[],
  ) => ({
    finaleOpen: open,
    streak: s.streak,
    activeToday: s.activeToday,
    barya: s.barya,
    earnedIds: new Set(earned.map((a) => a.id)),
  });
  const seen = useRef(snapshot(summary, finaleAvailability === 'OPEN', achievements.earned));
  // The streak ignition (the first activity of a new day raised the streak) plays first; the unlock shows wait for it.
  const [streakShow, setStreakShow] = useState<{ from: number; to: number } | null>(null);
  const [badgeQueue, setBadgeQueue] = useState<readonly AchievementProgress[]>([]);
  const [previewBadge, setPreviewBadge] = useState<AchievementProgress | null>(null);
  // Waits one commit after leaving focusMode so App's return-focus effect runs before any queued badge dialog opens.
  const [badgesReady, setBadgesReady] = useState(!focusMode);
  const streakRise = !focusMode && !seen.current.activeToday && summary.activeToday && summary.streak > seen.current.streak;
  // The streak-lost scene (it opens on the first page with the header) is waited for too.
  const waiting = streakRise || streakShow !== null || summary.lostStreak > 0;
  // Barya earned meanwhile fly into the header's chip once nothing else is showing (never with reduced motion).
  const reduceMotion = usePrefersReducedMotion();
  const [coins, setCoins] = useState<{ from: number; to: number } | null>(null);
  const [coinsLanded, setCoinsLanded] = useState(false);
  const coinsPending = !focusMode && !reduceMotion && summary.barya > seen.current.barya;
  const coinsShowing = coins !== null || coinsPending;
  const finalePending = !focusMode && !seen.current.finaleOpen && finaleAvailability === 'OPEN';
  useEffect(() => {
    if (focusMode) {
      setBadgesReady(false);
      return;
    }
    const before = seen.current;
    const now = snapshot(summary, finaleAvailability === 'OPEN', achievements.earned);
    seen.current = now;
    // Module badges already play their own MilestoneSpotlight inside BossFightView on first clear.
    const unlocked = newlyEarnedAchievements(before.earnedIds, achievements).filter((b) => b.category !== 'MODULE');
    if (unlocked.length > 0) setBadgeQueue((q) => [...q, ...unlocked]);
    if (!before.finaleOpen && now.finaleOpen) setFinaleUnlock(true);
    if (!before.activeToday && now.activeToday && now.streak > before.streak) setStreakShow({ from: before.streak, to: now.streak });
    if (now.barya > before.barya && !reduceMotion) setCoins((c) => ({ from: c?.from ?? before.barya, to: now.barya }));
    setBadgesReady(true);
  }, [focusMode, finaleAvailability, summary, achievements, reduceMotion]);
  const rebase = () => {
    seen.current = snapshot(progress.getSummary(), finale.availability() === 'OPEN', progress.getAchievements().earned);
    setBadgeQueue([]);
  };
  const navCurrent: NavDestination = storeOpen ? 'STORE' : dictionaryOpen || selected ? 'LESSONS' : page;
  const wide = !(welcomeOpen || nicknameOpen || finaleOpen || storeOpen || reviewOpen || speedrunOpen || practiceId || lessonNumber || bossOpen || quizOpen);
  let view;
  // The page under the header, for the unlock shows that play on it (the coins wait for them).
  let shows: 'MODULE' | 'HOME' | null = null;
  if (welcomeOpen) {
    view = <WelcomeFlow initial={welcome} greeting={lessons.mascotLine({ kind: 'WELCOME_HELLO' }, tone)} replay={welcome !== null} onDone={finishWelcome} />;
  } else if (nicknameOpen) {
    view = (
      <Suspense fallback={<Loading label="Loading the nickname screen…" />}>
        <NicknameView letters={alphabetLetters} practice={lessonPractice} cameraVideo={cameraVideo} onSave={saveNickname} onBack={closeNickname} />
      </Suspense>
    );
  } else if (dictionaryOpen) {
    view = (
      <Suspense fallback={<Loading label="Loading the Sign Dictionary…" />}>
        <SignDictionaryView
          catalog={catalog}
          search={dictionarySearch}
          onSearchChange={setDictionarySearch}
          onPractice={practiseFromDictionary}
          returnTo={dictionaryReturn}
          onBack={closeDictionary}
          isMastered={(id) => progress.isSignMastered(id)}
        />
      </Suspense>
    );
  } else if (finaleOpen) {
    view = (
      <Suspense fallback={<Loading label="Loading Alphabet Finale…" />}>
        <AlphabetFinaleView
          finale={finale}
          practice={finalePractice}
          cameraVideo={cameraVideo}
          cheer={() => lessons.mascotLine({ kind: 'CORRECT' }, tone)}
          onBack={closeFinale}
        />
      </Suspense>
    );
  } else if (storeOpen) {
    view = (
      <Suspense fallback={<Loading label="Loading the store…" />}>
        <StoreView
          store={store}
          earnedToday={summary.baryaToday}
          greeting={lessons.mascotLine({ kind: 'STORE_HELLO' }, tone)}
          thanks={lessons.mascotLine({ kind: 'STORE_THANKS' }, tone)}
          onBought={() => setProgressVersion((v) => v + 1)}
          onBack={closeStore}
        />
      </Suspense>
    );
  } else if (reviewOpen) {
    view = (
      <Suspense fallback={<Loading label="Loading Daily Review…" />}>
        <QuizView
          source={reviewSource}
          greeting={lessons.mascotLine({ kind: 'REVIEW_HELLO' }, tone)}
          title="Daily Review"
          unavailableText="Nothing to review yet: finish a lesson first."
          backLabel="Back to home"
          retryLabel="Review again"
          practice={lessonPractice}
          cameraVideo={cameraVideo}
          tone={tone}
          say={(correct) => lessons.mascotLine({ kind: correct ? 'CORRECT' : 'WRONG' }, tone)}
          onBack={closeReview}
          camera={{ off: lessonCameraOff, onOffChange: setLessonCameraOff }}
        />
      </Suspense>
    );
  } else if (speedrunOpen) {
    view = (
      <Suspense fallback={<Loading label="Loading Speedrun…" />}>
        <SpeedrunView speedrun={speedrun} practice={lessonPractice} cameraVideo={cameraVideo} letters={alphabetLetters} onBack={closeSpeedrun} />
      </Suspense>
    );
  } else if (selected && practiceId) {
    view = (
      <Suspense fallback={<Loading label="Loading practice…" />}>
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
    const moduleLessons = lessons.listLessons(selected.slug);
    const nextInModule = moduleLessons.find((l) => l.number === lessonNumber + 1);
    const moveOn = nextInModule
      ? {
          label: nextInModule.bonus ? 'Next: Bonus round' : `Next: Lesson ${nextInModule.number}`,
          onStart: () => openLesson(nextInModule.number),
        }
      : boss.isBossFightAvailable(selected.slug)
        ? {
            label: 'Go to Boss Fight',
            onStart: () => {
              closeLesson();
              openBoss();
            },
          }
        : undefined;
    // Guide, don't lock (user decision after the HCI demo, Dec 4): until a lesson is mastered its finish offers its next
    // stage first; moving on stays one click away.
    const thisLesson = moduleLessons.find((l) => l.number === lessonNumber);
    const stageNext = thisLesson ? nextStageName(thisLesson) : null;
    const nextAction = stageNext ? { label: `Next: Lesson ${lessonNumber} · ${stageNext}`, onStart: () => openLesson(lessonNumber) } : moveOn;
    const skipAction =
      stageNext && moveOn ? { label: moveOn.label.replace(/^Next: /, 'Skip to ').replace(/^Go to Boss Fight$/, 'Skip to the Boss Fight'), onStart: moveOn.onStart } : undefined;
    view = (
      <Suspense fallback={<Loading label="Loading lesson…" />}>
        <LessonView
          key={`${selected.slug}-${lessonNumber}-${lessonRuns}`}
          lessons={lessons}
          practice={lessonPractice}
          cameraVideo={cameraVideo}
          tone={tone}
          module={selected}
          lessonNumber={lessonNumber}
          cameraOff={lessonCameraOff}
          onCameraOffChange={setLessonCameraOff}
          nextAction={nextAction}
          skipAction={skipAction}
          onBack={closeLesson}
          onFinished={() => lessonFinished(selected.slug)}
          onChooseNickname={alphabetLetters.length > 0 ? chooseNicknameFromLesson : undefined}
        />
      </Suspense>
    );
  } else if (selected && bossOpen) {
    view = (
      <Suspense fallback={<Loading label="Loading Boss Fight…" />}>
        <BossFightView
          boss={boss}
          practice={lessonPractice}
          cameraVideo={cameraVideo}
          module={selected}
          tone={tone}
          firstClear={bossFirstClear.current}
          onBack={closeBoss}
        />
      </Suspense>
    );
  } else if (selected && quizOpen && quizSource) {
    view = (
      <Suspense fallback={<Loading label="Loading quiz…" />}>
        <QuizView
          source={quizSource}
          title={`Module quiz — ${selected.titleEnglish}`}
          unavailableText="Finish a lesson of this module first."
          backLabel="Back to lessons"
          retryLabel="Retry quiz"
          practice={lessonPractice}
          cameraVideo={cameraVideo}
          tone={tone}
          say={(correct) => lessons.mascotLine({ kind: correct ? 'CORRECT' : 'WRONG' }, tone)}
          onBack={closeQuiz}
          onReview={reviewSign}
        />
      </Suspense>
    );
  } else if (selected) {
    shows = 'MODULE';
    view = (
      <ModuleDetail
        module={selected}
        celebrate={celebrate}
        nickname={progress.getNickname()}
        tone={tone}
        lessons={lessons.listLessons(selected.slug)}
        quizAvailable={lessons.isQuizAvailable(selected.slug)}
        onStartQuiz={openQuiz}
        quizButtonRef={quizButton}
        bossAvailable={boss.isBossFightAvailable(selected.slug)}
        cleared={progress.isModuleCleared(selected.slug)}
        onStartBoss={openBoss}
        bossButtonRef={bossButton}
        onStartLesson={openLesson}
        lessonButtonRef={(n, el) => void (lessonButtons.current[n] = el)}
        headingRef={detailHeading}
        modules={modules}
        onSwitch={openModule}
        onBack={backToModules}
        onPractice={openPractice}
        practiceButtonRef={(id, el) => void (practiceButtons.current[id] = el)}
        isMastered={(id) => progress.isSignMastered(id)}
        bossUnlock={bossUnlock === selected.slug ? { play: !waiting, onDone: () => setBossUnlock(null) } : undefined}
      />
    );
  } else if (modules.length === 0) {
    view = <p>{NO_REVIEWED}</p>;
  } else if (page === 'PROFILE') {
    view = (
      <Suspense fallback={<Loading label="Loading badges…" />}>
        <AchievementsView
          headingRef={pageHeading}
          nickname={progress.getNickname()}
          overview={achievements}
          onPreviewBadge={(badge) => setPreviewBadge(badge)}
        />
      </Suspense>
    );
  } else if (page === 'SETTINGS') {
    view = (
      <SettingsView
        headingRef={pageHeading}
        classroom={tone === 'CLASSROOM'}
        onToggleClassroom={toggleTone}
        highContrast={theme === 'high-contrast'}
        onToggleContrast={toggleTheme}
        hands={practice}
        nickname={nicknameLine}
        onOpenWelcome={() => setWelcomeOpen(true)}
        welcomeButtonRef={welcomeButton}
        backup={progress}
        onRestored={() => {
          rebase();
          setProgressVersion((v) => v + 1);
        }}
        onClear={() => {
          progress.clearProgress();
          rebase();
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
          mascotLine={lessons.mascotLine({ kind: 'GAMES_HELLO' }, tone)}
          speedrunAvailable={speedrunAvailable}
          onOpenSpeedrun={openSpeedrun}
          speedrunButtonRef={speedrunButton}
          speedrunBest={progress.speedrunBest(false)}
          finaleOpen={finaleAvailability === 'OPEN'}
          finaleLocked={finaleAvailability === 'LOCKED'}
          finaleDone={finaleRecord.done}
          finaleBest={finaleRecord.bestMs > 0 ? clockTime(finaleRecord.bestMs) : null}
          onOpenFinale={() => openFinale('GAMES')}
          finaleButtonRef={finaleGamesButton}
        />
        {!speedrunAvailable && finaleAvailability === 'HIDDEN' && <p>No games in this version yet.</p>}
      </div>
    );
  } else {
    shows = 'HOME';
    // The hero's button starts the path's current lesson, as its START node does.
    const upNext = nextLesson(modules, (slug) => lessons.listLessons(slug));
    view = (
      <div className="dashboard">
        <WelcomeBanner
          nickname={progress.getNickname()}
          tone={tone}
          line={welcomeLine(welcome ?? { motivation: null, experience: null })}
          // In the evening a streak not kept today: Mon worries (user decision, Dec 1: evening only).
          atRisk={summary.streak > 0 && !summary.activeToday && new Date().getHours() >= EVENING_HOUR ? summary.streak : undefined}
          next={
            upNext && {
              label: `${upNext.first ? 'Start' : 'Continue'}: ${upNext.bonus ? 'Bonus round' : `Lesson ${upNext.number}${upNext.stage ? ` ${upNext.stage}` : ''}`} · ${upNext.title}`,
              onStart: () => startLessonFromPath(upNext.slug, upNext.number),
              onJump: () => jumpToCurrent.current?.(),
            }
          }
        />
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
          celebrate={celebrate}
          lessonsOf={(slug) => lessons.listLessons(slug)}
          isCleared={(slug) => progress.isModuleCleared(slug)}
          onOpenModule={openModule}
          openButtonRef={(slug, el) => void (openButtons.current[slug] = el)}
          onStartLesson={startLessonFromPath}
          jumpRef={jumpToCurrent}
          onOpenDictionary={openDictionary}
          dictionaryButtonRef={dictionaryButton}
          tone={tone}
          finale={
            finaleAvailability === 'HIDDEN'
              ? undefined
              : {
                  open: finaleAvailability === 'OPEN',
                  done: finaleRecord.done,
                  onStart: () => openFinale('PATH'),
                  buttonRef: finalePathButton,
                  unlock: finaleUnlock ? { play: !waiting, onDone: () => setFinaleUnlock(false) } : undefined,
                }
          }
        />
        {(speedrunAvailable || finaleAvailability === 'OPEN') && (
          <GamesPanel
            speedrunAvailable={speedrunAvailable}
            onOpenSpeedrun={openSpeedrun}
            speedrunButtonRef={speedrunButton}
            speedrunBest={progress.speedrunBest(false)}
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

  const unlockShowing = (shows === 'MODULE' && bossUnlock !== null && bossUnlock === selected?.slug) || (shows === 'HOME' && (finaleUnlock || finalePending) && finaleAvailability !== 'HIDDEN');
  return (
    <>
      {!focusMode && (
        <a
          href="#main-content"
          className="skip-link"
          onClick={(e) => {
            e.preventDefault();
            mainRef.current?.focus();
          }}
        >
          Skip to main content
        </a>
      )}
      {welcomeOpen ? (
        // The welcome screens' plain header (the design): the name, and High contrast from the very first screen.
        <header className="app-header">
          <a
            href="/"
            className="brand brand-home"
            onClick={(e) => {
              e.preventDefault();
              goHome();
            }}
          >
            <Mascot pose="avatar" size={32} />
            <h1 className="brand-name">
              MonkeySign<span className="visually-hidden"> — Learn Filipino Sign Language</span>
            </h1>
          </a>
          <div className="header-tools">
            <button type="button" aria-pressed={theme === 'high-contrast'} onClick={toggleTheme}>
              <Contrast aria-hidden="true" size={18} /> <span className="tool-label">High contrast</span>
            </button>
          </div>
        </header>
      ) : focusMode ? null : (
      <header className="app-header">
        <a
          href="/"
          className="brand brand-home"
          onClick={(e) => {
            e.preventDefault();
            goHome();
          }}
        >
          <Mascot pose="avatar" size={40} />
          <div>
            <p>Filipino Sign Language (FSL)</p>
            <h1>Learn Filipino Sign Language</h1>
          </div>
        </a>
        <div className="header-tools">
          {/* The design's stat corner. Hidden in lessons and games: nothing to leave them for. */}
          {!focusMode && (
            <>
              <span className="chip chip-streak" role="img" aria-label={`Streak: ${days(summary.streak)} · Best: ${summary.bestStreak}`}>
                <Flame aria-hidden="true" size={16} /> {summary.streak}
              </span>
              <button
                type="button"
                ref={storeChip}
                className={`chip chip-barya${coinsLanded ? ' is-bump' : ''}`}
                aria-label={`${summary.barya} Barya — open the Sari-Sari Store`}
                onClick={() => openStore('CHIP')}
              >
                <Coins aria-hidden="true" size={16} /> {coins ? <TickingCount from={coins.from} to={coins.to} run={coinsLanded} /> : summary.barya}
              </button>
              <span className="chip chip-mastered" role="img" aria-label={`Signs mastered: ${summary.mastered} of ${summary.total}`}>
                <CircleCheck aria-hidden="true" size={16} /> {summary.mastered}/{summary.total}
              </span>
              <button
                type="button"
                className="chip chip-badges"
                aria-label={`${achievements.earned.length} of ${achievements.all.length} badges earned — view profile and achievements`}
                onClick={() => navigate('PROFILE')}
              >
                <Award aria-hidden="true" size={16} /> {achievements.earned.length}
              </button>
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
        {!focusMode && (
          <AppNav
            current={navCurrent}
            onNavigate={navigate}
            learner={progress.getNickname()}
            week={summary.week}
            xp={achievements.xp}
            earnedBadges={achievements.earned.length}
          />
        )}
        <main id="main-content" ref={mainRef} tabIndex={-1} className={wide ? 'wide' : focusMode ? 'focus-main' : storeOpen ? 'activity store-main' : 'activity'}>
          <ShellSettings.Provider
            value={{ classroom: tone === 'CLASSROOM', highContrast: theme === 'high-contrast', onToggleClassroom: toggleTone, onToggleContrast: toggleTheme }}
          >
            {view}
          </ShellSettings.Provider>
        </main>
      </div>
      {coins && !focusMode && !waiting && !unlockShowing && !previewBadge && (
        <CoinFlight
          target={storeChip}
          onLanded={() => setCoinsLanded(true)}
          onDone={() => {
            setCoins(null);
            setCoinsLanded(false);
          }}
        />
      )}
      {summary.lostStreak > 0 && !focusMode && (
        <StreakLost
          days={summary.lostStreak}
          best={summary.bestStreak}
          tone={tone}
          onDone={() => {
            progress.settleLostStreak();
            rebase();
            setProgressVersion((v) => v + 1);
          }}
        />
      )}
      {streakShow && !focusMode && (
        <StreakIgnition
          from={streakShow.from}
          to={streakShow.to}
          week={summary.week}
          today={(new Date().getDay() + 6) % 7}
          tone={tone}
          onDone={() => setStreakShow(null)}
        />
      )}
      {(previewBadge || (!focusMode && badgesReady && !waiting && !unlockShowing && !coinsShowing && badgeQueue.length > 0)) && (() => {
        const badge = previewBadge ?? badgeQueue[0];
        return (
          <MilestoneSpotlight
            key={badge.id}
            kicker="Badge unlocked"
            title={badge.title}
            stats={`${badge.subtitle} · ${badge.description}`}
            onContinue={() => {
              if (previewBadge) setPreviewBadge(null);
              else setBadgeQueue((q) => q.slice(1));
            }}
          >
            <BadgeArt art={badge.art} variant="medal" size={168} className="badge-spotlight-art" />
          </MilestoneSpotlight>
        );
      })()}
    </>
  );
}

const clockTime = (ms: number) => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
/** From 6 pm a streak not kept today is at risk (it ends at midnight). */
const EVENING_HOUR = 18;

