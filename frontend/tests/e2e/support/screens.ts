// Every screen of the app a learner can reach, with a way to open each one: shared by the layout, target-size,
// contrast, zoom and focus checks (M5). A seeded record makes the Daily Review, the store and the Boss Fight reachable.
import { expect, type Locator, type Page } from '@playwright/test';
import { seedMathRandom } from './seededRandom';
import { skipIntros, start } from './lessonSteps';
import { answerCameraOfferMyself, cameraOffer, answerBossOfferWithout, answerSpeedrunOfferWithout } from './fixtures';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export interface Screen {
  name: string;
  open: (page: Page) => Promise<void>;
  /** The control a keyboard user can reach on this screen to leave it (checked by the focus sweep). */
  primary: (page: Page) => Locator;
  /** A page outside the app shell (no High contrast toggle of its own): it only follows the saved theme. */
  standalone?: boolean;
}

/**
 * Progress that opens everything: two modules cleared, five letters due for review, items owned. A–M: Lesson 1 learned
 * (Practice next), Lesson 2 practised (Master next), Lesson 3 new (the Learn lesson). 400 XP: three badges earned
 * (already earned on load, so no pop-up), so the Achievements page shows its Celebrate buttons to the checks.
 */
export const SEED = {
  v: 1,
  lessons: { 'alphabet-a-m': [1, 2], 'everyday-greetings': [1] },
  stages: { 'alphabet-a-m': { 2: 2 } },
  cleared: ['alphabet-a-m', 'everyday-greetings'],
  signs: Object.fromEntries(
    ['a', 'b', 'c', 'd', 'e'].map((l) => [`alphabet-${l}`, { m: 0, seen: '2026-11-22', due: '2026-11-23' }]),
  ),
  streak: { current: 1, best: 1, last: '2026-11-22' },
  speedrunBest: { timed: 4, relaxed: 2 },
  barya: 100,
  items: { BROWNOUT_PASS: 1, KAPE: 1, PANDESAL: 1, PAMATO: 1 },
  xp: 400,
};

/** Fake clock, seeded record (once per tab session), seeded randomness: the same screens every run. */
export async function prepare(page: Page, theme: 'standard' | 'high-contrast' = 'standard') {
  await page.clock.install({ time: new Date('2026-11-23T09:00:00') });
  await seedMathRandom(page, 1);
  await page.addInitScript(
    ([record, t]) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('handson.progress', JSON.stringify(record));
        if (t === 'high-contrast') localStorage.setItem('handson.theme', 'high-contrast');
      }
    },
    [SEED, theme] as const,
  );
}

const goto = (url: string) => async (p: Page) => {
  await p.goto(url);
};

export const SCREENS: Screen[] = [
  { name: 'dashboard', open: goto('/'), primary: (p) => button(p, 'High contrast') },
  { name: 'module page', open: goto('/?module=alphabet-a-m'), primary: (p) => button(p, 'Back to modules') },
  { name: 'practice page', open: goto('/?module=alphabet-a-m&practice=alphabet-a'), primary: (p) => button(p, 'Back to references') },
  {
    // Every sign is a camera sign since Dec 4: Self-Check Mode is chosen on the practice page.
    name: 'self-check video page',
    open: async (p) => {
      await p.goto('/?module=everyday-greetings&practice=goodbye');
      await button(p, 'Switch to Self-Check Mode (No Camera)').click();
      await expect(button(p, 'I practiced this reference')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to references'),
  },
  {
    name: 'lesson introduction',
    open: async (p) => {
      await p.goto('/?module=alphabet-a-m');
      await start(p, 3).click();
    },
    primary: (p) => button(p, 'Continue'),
  },
  {
    name: 'lesson exercise',
    open: async (p) => {
      await p.goto('/?module=alphabet-a-m');
      await start(p, 3).click();
      await skipIntros(p, 4);
      await expect(p.locator('#exercise-prompt')).toBeVisible();
    },
    primary: (p) => button(p, 'Back'),
  },
  {
    name: 'lesson Practice (an exercise)',
    open: async (p) => {
      await p.goto('/?module=alphabet-a-m');
      await start(p, 1).click();
      await expect(p.locator('#exercise-prompt')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to lessons'),
  },
  {
    name: 'lesson Master (rules)',
    open: async (p) => {
      await p.goto('/?module=alphabet-a-m');
      await start(p, 2).click();
      await expect(p.getByLabel('Relaxed timing (no timer)')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to lessons'),
  },
  {
    name: 'lesson Master (a step: hearts and clock)',
    open: async (p) => {
      await p.goto('/?module=alphabet-a-m');
      await answerCameraOfferMyself(p);
      await start(p, 2).click();
      await button(p, 'Start Master').click();
      await cameraOffer(p).getByRole('button', { name: 'Continue without the camera', exact: true }).click();
      await expect(p.locator('#exercise-prompt')).toBeVisible();
      await expect(p.locator('.hud-chip.is-timer')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to lessons'),
  },
  {
    name: 'module quiz',
    open: async (p) => {
      await p.goto('/?module=everyday-greetings');
      await button(p, 'Start Module quiz').click();
      await expect(p.locator('#exercise-prompt')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to lessons'),
  },
  {
    name: 'Daily Review (camera choice)',
    open: async (p) => {
      await p.goto('/');
      await answerCameraOfferMyself(p);
      await button(p, 'Start Daily Review').click();
      await expect(cameraOffer(p)).toBeVisible();
    },
    primary: (p) => button(p, 'Decide later'), // a modal dialog: its own way out
  },
  {
    name: 'Daily Review (question)',
    open: async (p) => {
      await p.goto('/');
      await answerCameraOfferMyself(p);
      await button(p, 'Start Daily Review').click();
      await button(p, 'Continue without the camera').click();
      await expect(p.locator('#exercise-prompt')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to home'),
  },
  {
    name: 'Boss Fight start (with boosters)',
    open: async (p) => {
      await p.goto('/?module=everyday-greetings');
      await button(p, 'Start Boss Fight').click();
      await expect(p.getByLabel('Relaxed timing (no timer)')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to lessons'),
  },
  {
    name: 'Boss Fight (a prompt)',
    open: async (p) => {
      await p.goto('/?module=everyday-greetings');
      await button(p, 'Start Boss Fight').click();
      await button(p, 'Start Boss Fight').click();
      await answerBossOfferWithout(p);
      await expect(p.locator('#exercise-prompt')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to lessons'),
  },
  {
    name: 'Speedrun start',
    open: async (p) => {
      await p.goto('/');
      await button(p, 'Open Fingerspell Speedrun').click();
      await expect(p.getByLabel('Relaxed timing (2 minutes)')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to home'),
  },
  {
    // Opens once both alphabet Boss Fights are won: the seed's A–M plus N–Z, added before the page reads the record.
    name: 'Alphabet Finale start',
    open: async (p) => {
      await p.goto('/');
      await p.evaluate(() => {
        const record = JSON.parse(localStorage.getItem('handson.progress')!);
        record.cleared = [...new Set([...record.cleared, 'alphabet-a-m', 'alphabet-n-z'])];
        localStorage.setItem('handson.progress', JSON.stringify(record));
      });
      await p.reload();
      await button(p, 'Start Alphabet Finale').click();
      await expect(button(p, 'Enable camera')).toBeVisible();
    },
    primary: (p) => button(p, 'Back'),
  },
  {
    name: 'Speedrun (running)',
    open: async (p) => {
      await p.goto('/');
      await button(p, 'Open Fingerspell Speedrun').click();
      await button(p, 'Start Speedrun').click();
      await answerSpeedrunOfferWithout(p);
      await expect(p.locator('#speedrun-word')).toBeVisible();
    },
    primary: (p) => button(p, 'Back to home'),
  },
  {
    name: 'Sari-Sari Store',
    open: async (p) => {
      await p.goto('/');
      await button(p, 'Open Sari-Sari Store').click();
      await expect(p.getByRole('heading', { level: 2, name: 'Sari-Sari Store' })).toBeVisible();
    },
    primary: (p) => button(p, 'Back to home'),
  },
  {
    name: 'Sari-Sari Store (an item card open)',
    open: async (p) => {
      await p.goto('/');
      await button(p, 'Open Sari-Sari Store').click();
      await expect(p.getByRole('heading', { level: 2, name: 'Sari-Sari Store' })).toBeVisible();
      if (await button(p, 'Pandesal').isVisible()) {
        await button(p, 'Pandesal').focus();
        await expect(p.getByRole('group', { name: 'Pandesal', exact: true })).toBeVisible();
      }
    },
    primary: (p) => button(p, 'Back to home'),
  },
  {
    name: 'Settings page',
    open: async (p) => {
      await p.goto('/');
      await button(p, 'Settings').click();
      await expect(p.getByRole('heading', { level: 2, name: 'Settings' })).toBeFocused();
    },
    primary: (p) => button(p, 'Home'),
  },
  {
    name: 'Games page',
    open: async (p) => {
      await p.goto('/');
      await button(p, 'Games').click();
      await expect(p.getByRole('heading', { level: 2, name: 'Games' })).toBeFocused();
    },
    primary: (p) => button(p, 'Home'),
  },
  {
    name: 'Achievements page',
    open: async (p) => {
      await p.goto('/');
      // The sidebar's learner card from 900 px; the header's badges chip on narrower screens.
      await p.locator('button.nav-learner:visible, button.chip-badges:visible').first().click();
      await expect(p.locator('#profile-heading')).toBeFocused();
    },
    primary: (p) => button(p, 'Home'),
  },
  {
    name: 'evaluation page (start)',
    standalone: true,
    open: goto('/?evaluation=1'),
    primary: (p) => button(p, 'Start next participant'),
  },
  {
    name: 'evaluation page (Pre-Test form)',
    standalone: true,
    open: async (p) => {
      await p.goto('/?evaluation=1');
      await p.getByLabel('Participant code').selectOption('P01');
      await button(p, 'Pre-Test').click();
      await expect(p.getByRole('heading', { level: 1, name: 'Pre-Test — P01' })).toBeVisible();
    },
    primary: (p) => button(p, 'Back without saving'),
  },
  {
    name: 'evaluation page (SUS form)',
    standalone: true,
    open: async (p) => {
      await p.goto('/?evaluation=1');
      await p.getByLabel('Participant code').selectOption('P01');
      await button(p, 'SUS questionnaire').click();
      await expect(p.getByRole('heading', { level: 1, name: 'SUS questionnaire — P01' })).toBeVisible();
    },
    primary: (p) => button(p, 'Back without saving'),
  },
  {
    name: 'Clear Device Progress (confirm)',
    open: async (p) => {
      await p.goto('/');
      await button(p, 'Settings').click(); // device progress lives in Settings
      await button(p, 'Clear Device Progress').click();
      await expect(button(p, 'Yes, clear it')).toBeVisible();
    },
    primary: (p) => button(p, 'Cancel'),
  },
  // Last: these clear the saved progress and welcome answers for the rest of a walk through every screen.
  {
    name: 'welcome (first visit)',
    open: async (p) => {
      await p.goto('/');
      await p.evaluate(() => {
        localStorage.removeItem('handson.progress');
        localStorage.removeItem('handson.welcome');
      });
      await p.reload();
      await expect(p.getByRole('heading', { level: 2, name: 'Looking for a SIGN to learn FSL?' })).toBeVisible();
    },
    primary: (p) => button(p, 'Get started'),
  },
  {
    name: 'welcome (learning goal)',
    open: async (p) => {
      await p.goto('/');
      await p.evaluate(() => {
        localStorage.removeItem('handson.progress');
        localStorage.removeItem('handson.welcome');
      });
      await p.reload();
      await button(p, 'Get started').click();
      await expect(p.getByRole('heading', { level: 2, name: 'Why are you learning FSL?' })).toBeFocused();
    },
    primary: (p) => button(p, 'Continue'),
  },
];

/** The element reaching furthest right of the viewport, for a failure message ("" when nothing overflows). */
export const widestOverflow = (page: Page) =>
  page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    let worst: { sel: string; right: number } | null = null;
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > w + 0.5 && (!worst || r.right > worst.right)) {
        const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '';
        worst = { sel: `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls} "${(el.textContent ?? '').trim().slice(0, 30)}"`, right: Math.round(r.right) };
      }
    }
    return worst ? `${worst.sel} reaches ${worst.right}px (viewport ${w}px)` : '';
  });
