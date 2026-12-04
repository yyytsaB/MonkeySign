import { answerCameraOfferMyself, expect, test, type Page } from './support/fixtures';

// The design pass (Nov 29): first-visit welcome screens, the main navigation, the Settings and Games pages and the
// home learning path. The other specs start "already welcomed" (playwright.config.ts); this one starts fresh.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 2, name });
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('handson.welcome'));

test.describe('first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('landing, goal and experience: two fixed answers kept on the device, then home; never asked again', async ({ page }) => {
    await page.goto('/');
    await expect(heading(page, 'Looking for a SIGN to learn FSL?')).toBeVisible();
    await expect(nav(page)).toHaveCount(0); // a focused first screen: no navigation yet
    await expect(page.getByRole('banner').getByRole('button', { name: 'High contrast', exact: true })).toBeVisible();
    expect(await stored(page)).toBeNull(); // just looking writes nothing

    await button(page, 'Get started').click();
    await expect(heading(page, 'Why are you learning FSL?')).toBeFocused();
    const goal = button(page, 'Support the Deaf community');
    await goal.click();
    await expect(goal).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'Continue').click();

    await expect(heading(page, 'Do you have any experience in sign language?')).toBeFocused();
    await expect(page.getByRole('textbox')).toHaveCount(0); // no name field: Mon learns a fingerspelled nickname later
    await page.getByRole('button', { name: /I'm a beginner at signing/ }).click();
    await button(page, 'Start learning FSL').click();

    await expect(page.getByRole('main')).toBeFocused();
    await expect(page.getByText('Thank you for learning to meet the Deaf community in FSL. Pick up your next lesson.')).toBeVisible();
    expect(JSON.parse((await stored(page))!)).toEqual({ v: 1, motivation: 'COMMUNITY', experience: 'BEGINNER' });
    await page.reload();
    await expect(heading(page, 'Your progress')).toBeVisible();
  });

  test('the landing sits on one surface right under the header, with nothing to scroll (1366 x 840)', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.goto('/');
    await expect(heading(page, 'Looking for a SIGN to learn FSL?')).toBeVisible();
    const layout = await page.evaluate(() => {
      const header = document.querySelector('header')!.getBoundingClientRect();
      const surface = document.querySelector('main')!.parentElement!.getBoundingClientRect();
      return { gap: surface.top - header.bottom, overflow: document.documentElement.scrollHeight - innerHeight };
    });
    expect(layout.gap).toBe(0); // the surface colour starts at the header, not below a band of the page colour
    expect(layout.overflow).toBeLessThanOrEqual(0);
  });

  test('the landing: Mon says hello over three sample signs; the two questions say which step they are', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Kumusta! Ready to sign?')).toBeVisible();
    for (const letter of ['a', 'b', 'c']) await expect(page.locator(`img[src$="letter-${letter}.jpg"]`)).toBeVisible();
    await expect(page.getByText('Saved right on this device · No account needed', { exact: true })).toBeVisible();
    await button(page, 'Get started').click();
    await expect(page.getByText('Step 1 of 2', { exact: true })).toBeVisible();
    await button(page, 'Continue').click();
    await expect(page.getByText('Step 2 of 2', { exact: true })).toBeVisible();
  });

  test('"I already have progress here" goes straight home without answers', async ({ page }) => {
    await page.goto('/');
    await button(page, 'I already have progress here').click();
    await expect(heading(page, 'Your progress')).toBeVisible();
    expect(JSON.parse((await stored(page))!)).toEqual({ v: 1, motivation: null, experience: null });
  });

  test('skipping both questions still finishes the welcome', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Get started').click();
    await button(page, 'Skip for now').click();
    await button(page, 'Skip for now').click();
    await expect(page.getByText('Pick up your next FSL lesson or sharpen your fingerspelling today.')).toBeVisible();
    expect(JSON.parse((await stored(page))!)).toEqual({ v: 1, motivation: null, experience: null });
  });

  test('a direct module link, or progress already on the device, skips the welcome', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await expect(heading(page, 'Everyday Greetings')).toBeVisible();
    await page.evaluate(() =>
      localStorage.setItem(
        'handson.progress',
        JSON.stringify({ v: 1, lessons: { 'everyday-greetings': [1] }, cleared: [], signs: {}, streak: { current: 1, best: 1, last: '2026-11-28' }, speedrunBest: { timed: 0, relaxed: 0 }, barya: 15, items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 } }),
      ),
    );
    await page.goto('/');
    await expect(heading(page, 'Your progress')).toBeVisible();
    expect(await stored(page)).toBeNull();
  });
});

test.describe('navigation', () => {
  test('Settings and Games pages take focus, mark the current item, and Escape goes home', async ({ page }) => {
    await page.goto('/');
    await expect(button(page, 'Home')).toHaveAttribute('aria-current', 'page');
    await button(page, 'Settings').click();
    await expect(heading(page, 'Settings')).toBeFocused();
    await expect(button(page, 'Settings')).toHaveAttribute('aria-current', 'page');
    await expect(button(page, 'Classroom Mode: Off')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(heading(page, 'Your progress')).toBeVisible();
    await expect(page.getByRole('main')).toBeFocused();

    await button(page, 'Games').click();
    await expect(heading(page, 'Games')).toBeFocused();
    await button(page, 'Open Fingerspell Speedrun').click();
    await expect(nav(page)).toHaveCount(0); // games and lessons hide the navigation (focus mode)
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Fingerspell Speedrun')).toBeFocused(); // back on the Games page
    await expect(button(page, 'Games')).toHaveAttribute('aria-current', 'page');
  });

  test('Lessons opens the module to continue; Store opens the store; Daily opens the review', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Lessons').click();
    await expect(heading(page, 'FSL Alphabet: A–M')).toBeFocused();
    await expect(page.getByRole('navigation', { name: 'Switch module' }).getByRole('button', { name: 'FSL Alphabet: A–M' })).toHaveAttribute('aria-current', 'page');
    await page.getByRole('navigation', { name: 'Switch module' }).getByRole('button', { name: 'Everyday Greetings' }).click();
    await expect(heading(page, 'Everyday Greetings')).toBeFocused();
    await button(page, 'Store').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Sari-Sari Store' })).toBeVisible();
    await expect(button(page, 'Store')).toHaveAttribute('aria-current', 'page');
    await button(page, 'Daily').click();
    await expect(page.getByText('Nothing to review yet: finish a lesson first.')).toBeVisible();
  });

  test('Games: each game has its title; the Speedrun shows your best; a locked Finale says how to unlock it', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      const items = { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 };
      const record = { v: 1, lessons: {}, cleared: [], signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 28, relaxed: 0 }, barya: 0, items };
      localStorage.setItem('handson.progress', JSON.stringify(record));
    });
    await page.goto('/');
    await button(page, 'Games').click();
    await expect(page.getByText('Tara, laro tayo!')).toBeVisible();
    const speedrun = page.getByRole('article', { name: 'Fingerspell Speedrun' });
    await expect(speedrun).toContainText('Best: 28 letters');
    await expect(speedrun.getByRole('button', { name: 'Open Fingerspell Speedrun' })).toBeVisible();
    const finale = page.getByRole('article', { name: 'Alphabet Finale' });
    await expect(finale).toContainText('Beat both alphabet Boss Fights to unlock it.');
    await expect(button(page, 'Open Alphabet Finale')).toHaveCount(0);
    await page.getByRole('banner').getByRole('button', { name: 'Classroom Mode', exact: true }).click();
    await expect(page.getByText('Choose an activity to practise.')).toBeVisible();
  });

  test('home: the Games section stays compact, a card not stretched across the column (user review, Dec 1)', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.goto('/');
    await expect(page.getByRole('article', { name: 'Fingerspell Speedrun' })).toBeVisible();
    // One measurement, after the fonts: a late font swap moves everything between two separate reads.
    const { section, card, gap } = await page.evaluate(async () => {
      await document.fonts.ready;
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const c = box('[aria-labelledby="game-speedrun"]');
      return { section: box('.dashboard-games').width, card: { width: c.width, height: c.height }, gap: c.top - box('#games-heading').bottom };
    });
    expect(card.width).toBeLessThan(section * 0.6);
    expect(card.height).toBeLessThanOrEqual(260);
    expect(gap).toBeLessThanOrEqual(20);
  });

  test('Settings: Clear Device Progress stands apart from the backup and asks in place, Cancel first', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Settings').click();
    const backup = page.getByRole('region', { name: 'Device progress', exact: true });
    await expect(backup.getByRole('button', { name: 'Download my progress', exact: true })).toBeVisible();
    await expect(backup.getByRole('button', { name: 'Clear Device Progress', exact: true })).toHaveCount(0);
    const danger = page.getByRole('region', { name: 'Clear Device Progress', exact: true });
    await expect(danger).toContainText('Deletes lessons, streaks, Barya, store items and nickname on this device. Theme and Classroom Mode stay.');
    await danger.getByRole('button', { name: 'Clear Device Progress', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Clear Device Progress?', exact: true })).toBeVisible();
    await expect(button(page, 'Cancel')).toBeFocused();
    const gap = (await button(page, 'Cancel').boundingBox())!.y - (await page.locator('#clear-warning').evaluate((p) => p.getBoundingClientRect().bottom));
    expect(gap).toBeLessThan(40); // the answers sit right under the question, not below an empty band
    await page.keyboard.press('Escape');
    await expect(button(page, 'Clear Device Progress')).toBeFocused();
  });

  test('Settings: Classroom Mode and High contrast toggle and stay in step with the header', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Settings').click();
    await button(page, 'High contrast: Off').click();
    await expect(button(page, 'High contrast: On')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('banner').getByRole('button', { name: 'High contrast', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('high-contrast');
    await button(page, 'Classroom Mode: Off').click();
    await expect(page.getByRole('banner').getByRole('button', { name: 'Classroom Mode', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('Settings can open the welcome screens again', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Settings').click();
    await button(page, 'Open welcome screens').click();
    await expect(heading(page, 'Looking for a SIGN to learn FSL?')).toBeFocused();
    await button(page, 'Get started').click();
    await button(page, 'Connect with family & friends').click();
    await button(page, 'Continue').click();
    await button(page, 'Start learning FSL').click();
    await expect(page.getByText('Every sign brings you closer to family and friends. Pick up your next lesson.')).toBeVisible();
  });

  test('on a phone the header keeps its four stats and both toggles on one row under the name', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      const items = { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 };
      const record = { v: 1, lessons: {}, cleared: [], signs: {}, streak: { current: 12, best: 12, last: null }, speedrunBest: { timed: 0, relaxed: 0 }, barya: 100, items };
      localStorage.setItem('handson.progress', JSON.stringify(record));
    });
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto('/');
    const banner = page.getByRole('banner');
    const row = (await banner.getByRole('button', { name: '100 Barya — open the Sari-Sari Store', exact: true }).boundingBox())!.y;
    for (const name of ['Classroom Mode', 'High contrast']) {
      expect(Math.abs((await banner.getByRole('button', { name, exact: true }).boundingBox())!.y - row), name).toBeLessThanOrEqual(2);
    }
  });

  test('on a phone the navigation is a bottom tab bar with large targets', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto('/');
    const bar = await nav(page).boundingBox();
    expect(bar!.y + bar!.height).toBeGreaterThanOrEqual(699);
    for (const name of ['Home', 'Lessons', 'Daily', 'Games', 'Store', 'Settings']) {
      expect((await button(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('home learning path', () => {
  test('the first lesson carries START; its node starts the lesson; leaving shows the module page', async ({ page }) => {
    await page.goto('/');
    const first = button(page, 'Lesson 1 of FSL Alphabet: A–M');
    await expect(first).toBeEnabled();
    await expect(first).toHaveAccessibleDescription(/Lesson 1 Learn and practice 5 signs in FSL Alphabet: A–M\. Ready to start/);
    await expect(button(page, 'Lesson 2 of FSL Alphabet: A–M')).toBeDisabled();
    await button(page, 'Jump to current lesson').click();
    await expect(first).toBeFocused();
    await first.click();
    await expect(page.getByRole('progressbar', { name: 'Lesson progress' })).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0); // the camera offer is answered first (fixtures), or Escape would only close it
    await page.keyboard.press('Escape');
    await expect(button(page, 'Start Lesson 1')).toBeFocused();
  });

  test("a new learner's hero button starts Lesson 1; leaving shows the module page, as from the path", async ({ page }) => {
    await answerCameraOfferMyself(page); // answered before Escape: otherwise Escape can land on the offer as it opens
    await page.goto('/');
    await button(page, 'Start: Lesson 1 · FSL Alphabet: A–M').click();
    await expect(page.getByRole('progressbar', { name: 'Lesson progress' })).toBeVisible();
    await button(page, 'Decide later').click();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Start Lesson 1')).toBeFocused();
  });

  test("after a lesson the hero's button continues it at its next stage (guide, don't lock: Dec 4); the next lesson stays open", async ({ page }) => {
    const record = {
      v: 1,
      lessons: { 'alphabet-a-m': [1] },
      cleared: [],
      signs: {},
      streak: { current: 0, best: 0, last: null },
      speedrunBest: { timed: 0, relaxed: 0 },
      barya: 0,
      items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
    };
    await page.addInitScript((r) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }, record);
    await page.goto('/');
    await expect(button(page, 'Continue: Lesson 1 Practice · FSL Alphabet: A–M')).toBeVisible();
    await expect(button(page, 'Lesson 2 of FSL Alphabet: A–M')).toHaveAccessibleDescription(/Ready to start/);
  });

  test("once a unit's lessons are mastered, the hero's button names its bonus round, not a Lesson 4", async ({ page }) => {
    const record = {
      v: 1,
      lessons: { 'alphabet-a-m': [1, 2, 3] },
      stages: { 'alphabet-a-m': { 1: 3, 2: 3, 3: 3 } },
      cleared: [],
      signs: {},
      streak: { current: 0, best: 0, last: null },
      speedrunBest: { timed: 0, relaxed: 0 },
      barya: 0,
      items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
    };
    await page.addInitScript((r) => localStorage.setItem('handson.progress', JSON.stringify(r)), record);
    await page.goto('/');
    await expect(button(page, 'Continue: Bonus round · FSL Alphabet: A–M')).toBeVisible();
    await expect(page.getByRole('button', { name: /Lesson 4/ })).toHaveCount(0);
  });

  test('each unit is a dropdown: only the current one starts open, and Jump to current lesson opens it again', async ({ page }) => {
    await page.goto('/');
    const am = button(page, 'FSL Alphabet: A–M');
    const nz = button(page, 'FSL Alphabet: N–Z');
    await expect(am).toHaveAttribute('aria-expanded', 'true');
    await expect(nz).toHaveAttribute('aria-expanded', 'false');
    await expect(button(page, 'Lesson 1 of FSL Alphabet: N–Z')).toBeHidden();
    await nz.click();
    await expect(nz).toHaveAttribute('aria-expanded', 'true');
    await expect(button(page, 'Lesson 1 of FSL Alphabet: N–Z')).toBeVisible();
    await am.click();
    await expect(button(page, 'Lesson 1 of FSL Alphabet: A–M')).toBeHidden();
    await button(page, 'Jump to current lesson').click();
    await expect(am).toHaveAttribute('aria-expanded', 'true');
    await expect(button(page, 'Lesson 1 of FSL Alphabet: A–M')).toBeFocused();
  });
});
