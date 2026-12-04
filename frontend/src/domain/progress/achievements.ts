import type { ProgressState } from './progress';

export type AchievementCategory = 'MODULE' | 'XP' | 'STREAK' | 'BOSS' | 'STORE';

export type BadgeArtId =
  | 'module-alphabet-a-m'
  | 'module-alphabet-n-z'
  | 'module-everyday-greetings'
  | 'module-common-phrases'
  | 'alphabet-finale'
  | 'banana-puso'
  | 'banana-dahon'
  | 'banana-isang-saging'
  | 'banana-kambal'
  | 'banana-piling'
  | 'banana-buwig'
  | 'streak-1'
  | 'streak-2'
  | 'streak-3'
  | 'streak-4'
  | 'ape-together-strong'
  | 'slow-and-steady'
  | 'suki-1'
  | 'suki-2'
  | 'suki-3'
  | 'suki-4';

export type AchievementStatus = 'EARNED' | 'IN_PROGRESS' | 'NOT_STARTED';

export interface AchievementDefinition {
  id: string;
  category: AchievementCategory;
  art: BadgeArtId;
  /** Present on module badges: the module whose Boss Fight unlocks this badge. */
  moduleSlug?: string;
  title: string;
  subtitle: string;
  description: string;
  target: number;
  unit: string;
  measure: (state: ProgressState) => number;
}

export interface AchievementProgress {
  id: string;
  category: AchievementCategory;
  art: BadgeArtId;
  moduleSlug?: string;
  title: string;
  subtitle: string;
  description: string;
  current: number;
  target: number;
  unit: string;
  status: AchievementStatus;
}

export interface BananaStageSummary {
  stageIndex: number;
  totalStages: number;
  currentTitle: string;
  currentArt: BadgeArtId;
  nextTitle: string | null;
  nextTargetXp: number | null;
}

export interface AchievementOverview {
  xp: number;
  all: readonly AchievementProgress[];
  earned: readonly AchievementProgress[];
  inProgress: readonly AchievementProgress[];
  notStarted: readonly AchievementProgress[];
  bananaStage: BananaStageSummary;
}

/** XP earned per finished learning activity (uncapped, never spent). */
export const XP_REWARDS = {
  LESSON: 50,
  LESSON_REPLAY: 20,
  PRACTICE: 40,
  MASTER: 60,
  STAGE_REPLAY: 20,
  QUIZ_RIGHT_ANSWER: 10,
  DAILY_REVIEW: 30,
  BOSS_WIN: 100,
  BOSS_REWIN: 50,
  SPEEDRUN_BASE: 15,
  SPEEDRUN_PER_LETTER: 2,
  FINALE_FIRST_CLEAR: 120,
  FINALE_REPLAY: 40,
} as const;

export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  // Module Badges (earned by beating each module's Boss Fight)
  {
    id: 'module-alphabet-a-m',
    category: 'MODULE',
    art: 'module-alphabet-a-m',
    moduleSlug: 'alphabet-a-m',
    title: 'Titik A–M',
    subtitle: 'FSL Alphabet: A–M',
    description: 'Beat the FSL Alphabet: A–M Boss Fight.',
    target: 1,
    unit: 'module',
    measure: (s) => (s.cleared.includes('alphabet-a-m') ? 1 : 0),
  },
  {
    id: 'module-alphabet-n-z',
    category: 'MODULE',
    art: 'module-alphabet-n-z',
    moduleSlug: 'alphabet-n-z',
    title: 'Titik N–Z',
    subtitle: 'FSL Alphabet: N–Z',
    description: 'Beat the FSL Alphabet: N–Z Boss Fight.',
    target: 1,
    unit: 'module',
    measure: (s) => (s.cleared.includes('alphabet-n-z') ? 1 : 0),
  },
  {
    id: 'module-everyday-greetings',
    category: 'MODULE',
    art: 'module-everyday-greetings',
    moduleSlug: 'everyday-greetings',
    title: 'Pagbati',
    subtitle: 'Everyday Greetings',
    description: 'Beat the Everyday Greetings Boss Fight.',
    target: 1,
    unit: 'module',
    measure: (s) => (s.cleared.includes('everyday-greetings') ? 1 : 0),
  },
  {
    id: 'module-common-phrases',
    category: 'MODULE',
    art: 'module-common-phrases',
    moduleSlug: 'common-phrases',
    title: 'Pahayag',
    subtitle: 'Common Phrases',
    description: 'Beat the Common Phrases Boss Fight.',
    target: 1,
    unit: 'module',
    measure: (s) => (s.cleared.includes('common-phrases') ? 1 : 0),
  },

  // Banana Growth XP Goals (6 stages: Puso ng Saging -> Isang Buwig)
  {
    id: 'xp-puso',
    category: 'XP',
    art: 'banana-puso',
    title: 'Puso ng Saging',
    subtitle: 'Banana Blossom',
    description: 'Earn 50 XP from lessons, reviews, and games.',
    target: 50,
    unit: 'XP',
    measure: (s) => s.xp,
  },
  {
    id: 'xp-dahon',
    category: 'XP',
    art: 'banana-dahon',
    title: 'Dahon ng Saging',
    subtitle: 'Banana Leaf',
    description: 'Earn 150 XP and grow your first broad banana leaf.',
    target: 150,
    unit: 'XP',
    measure: (s) => s.xp,
  },
  {
    id: 'xp-isang-saging',
    category: 'XP',
    art: 'banana-isang-saging',
    title: 'Isang Saging',
    subtitle: 'First Banana',
    description: 'Earn 350 XP to harvest your very first banana.',
    target: 350,
    unit: 'XP',
    measure: (s) => s.xp,
  },
  {
    id: 'xp-kambal',
    category: 'XP',
    art: 'banana-kambal',
    title: 'Kambal na Saging',
    subtitle: 'Twin Bananas',
    description: 'Earn 700 XP to grow a lucky pair of twin bananas.',
    target: 700,
    unit: 'XP',
    measure: (s) => s.xp,
  },
  {
    id: 'xp-piling',
    category: 'XP',
    art: 'banana-piling',
    title: 'Isang Piling',
    subtitle: 'Hand of Bananas',
    description: 'Earn 1,200 XP for a full hand of golden bananas.',
    target: 1200,
    unit: 'XP',
    measure: (s) => s.xp,
  },
  {
    id: 'xp-buwig',
    category: 'XP',
    art: 'banana-buwig',
    title: 'Isang Buwig',
    subtitle: 'Full Bunch',
    description: 'Earn 2,000 XP for a complete harvest bunch.',
    target: 2000,
    unit: 'XP',
    measure: (s) => s.xp,
  },

  // Streak Goals
  {
    id: 'streak-3',
    category: 'STREAK',
    art: 'streak-1',
    title: 'Ningas',
    subtitle: 'Spark · 3-day streak',
    description: 'Sign for 3 days in a row.',
    target: 3,
    unit: 'days',
    measure: (s) => Math.max(s.streak.current, s.streak.best),
  },
  {
    id: 'streak-7',
    category: 'STREAK',
    art: 'streak-2',
    title: 'Apoy',
    subtitle: 'Flame · 7-day streak',
    description: 'Sign for 7 days in a row.',
    target: 7,
    unit: 'days',
    measure: (s) => Math.max(s.streak.current, s.streak.best),
  },
  {
    id: 'streak-14',
    category: 'STREAK',
    art: 'streak-3',
    title: 'Sulo',
    subtitle: 'Torch · 14-day streak',
    description: 'Sign for 14 days in a row.',
    target: 14,
    unit: 'days',
    measure: (s) => Math.max(s.streak.current, s.streak.best),
  },
  {
    id: 'streak-30',
    category: 'STREAK',
    art: 'streak-4',
    title: 'Araw',
    subtitle: 'Sun · 30-day streak',
    description: 'Sign for 30 days in a row.',
    target: 30,
    unit: 'days',
    measure: (s) => Math.max(s.streak.current, s.streak.best),
  },

  // Boss Fight Special Achievements
  {
    id: 'ape-together-strong',
    category: 'BOSS',
    art: 'ape-together-strong',
    title: 'Walang Sablay',
    subtitle: 'Flawless Boss Victory',
    description: 'Beat Pagong in any Boss Fight without making a single mistake.',
    target: 1,
    unit: 'flawless win',
    measure: (s) => s.achievements.bossFlawlessWins,
  },
  {
    id: 'slow-and-steady',
    category: 'BOSS',
    art: 'slow-and-steady',
    title: 'Slow and Steady Wins the Race',
    subtitle: '5 Boss Losses in a Row',
    description: 'Lose to Pagong 5 times in a row — and keep coming back.',
    target: 5,
    unit: 'losses in a row',
    measure: (s) => s.achievements.maxBossLossStreak,
  },

  // Suki ni Mon (Sari-Sari Store Item Goals)
  {
    id: 'suki-5',
    category: 'STORE',
    art: 'suki-1',
    title: 'Suki ni Mon I',
    subtitle: '5 Store Items Used',
    description: 'Use 5 Sari-Sari Store items (boosters or Brownout Passes).',
    target: 5,
    unit: 'items',
    measure: (s) => s.achievements.powerupsUsed,
  },
  {
    id: 'suki-10',
    category: 'STORE',
    art: 'suki-2',
    title: 'Suki ni Mon II',
    subtitle: '10 Store Items Used',
    description: 'Use 10 Sari-Sari Store items (boosters or Brownout Passes).',
    target: 10,
    unit: 'items',
    measure: (s) => s.achievements.powerupsUsed,
  },
  {
    id: 'suki-15',
    category: 'STORE',
    art: 'suki-3',
    title: 'Suki ni Mon III',
    subtitle: '15 Store Items Used',
    description: 'Use 15 Sari-Sari Store items (boosters or Brownout Passes).',
    target: 15,
    unit: 'items',
    measure: (s) => s.achievements.powerupsUsed,
  },
  {
    id: 'suki-20',
    category: 'STORE',
    art: 'suki-4',
    title: 'Suki ni Mon IV',
    subtitle: '20 Store Items Used',
    description: 'Use 20 Sari-Sari Store items — Mon knows your order by heart.',
    target: 20,
    unit: 'items',
    measure: (s) => s.achievements.powerupsUsed,
  },
];

const XP_STAGES = ACHIEVEMENTS.filter((a) => a.category === 'XP');

/** Finds the module badge definition for a given module slug, if one exists. */
export function moduleBadgeFor(moduleSlug: string): AchievementDefinition | undefined {
  return ACHIEVEMENTS.find((a) => a.category === 'MODULE' && a.moduleSlug === moduleSlug);
}

/** Returns the handcrafted medallion art ID for a module's Boss Fight badge. */
export function moduleBadgeArt(moduleSlug: string): BadgeArtId {
  return moduleBadgeFor(moduleSlug)?.art ?? 'module-alphabet-a-m';
}

/**
 * Evaluates all badges against the learner's current device progress.
 * When `visibleModuleSlugs` is given, only module badges for modules currently in the catalog are shown.
 */
export function evaluateAchievements(
  state: ProgressState,
  visibleModuleSlugs?: readonly string[],
): AchievementOverview {
  const defs = visibleModuleSlugs
    ? ACHIEVEMENTS.filter((def) => def.category !== 'MODULE' || (def.moduleSlug !== undefined && visibleModuleSlugs.includes(def.moduleSlug)))
    : ACHIEVEMENTS;

  const all: AchievementProgress[] = defs.map((def) => {
    const raw = Math.max(0, def.measure(state));
    const current = Math.min(raw, def.target);
    const status: AchievementStatus =
      current >= def.target ? 'EARNED' : current > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
    return {
      id: def.id,
      category: def.category,
      art: def.art,
      moduleSlug: def.moduleSlug,
      title: def.title,
      subtitle: def.subtitle,
      description: def.description,
      current,
      target: def.target,
      unit: def.unit,
      status,
    };
  });

  const earned = all.filter((a) => a.status === 'EARNED');
  const inProgress = all.filter((a) => a.status === 'IN_PROGRESS');
  const notStarted = all.filter((a) => a.status === 'NOT_STARTED');

  let stageIndex = 0;
  for (let i = 0; i < XP_STAGES.length; i++) {
    if (state.xp >= XP_STAGES[i].target) stageIndex = i + 1;
  }
  const currentStageDef = stageIndex > 0 ? XP_STAGES[stageIndex - 1] : null;
  const nextStageDef = stageIndex < XP_STAGES.length ? XP_STAGES[stageIndex] : null;

  return {
    xp: state.xp,
    all,
    earned,
    inProgress,
    notStarted,
    bananaStage: {
      stageIndex,
      totalStages: XP_STAGES.length,
      currentTitle: currentStageDef ? currentStageDef.title : 'Seedling',
      currentArt: currentStageDef ? currentStageDef.art : 'banana-puso',
      nextTitle: nextStageDef ? nextStageDef.title : null,
      nextTargetXp: nextStageDef ? nextStageDef.target : null,
    },
  };
}

/** Returns badges newly earned compared to a previous snapshot of earned IDs. */
export function newlyEarnedAchievements(
  beforeEarnedIds: ReadonlySet<string>,
  after: AchievementOverview,
): readonly AchievementProgress[] {
  return after.earned.filter((a) => !beforeEarnedIds.has(a.id));
}
