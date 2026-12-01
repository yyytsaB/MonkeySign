import { expect, test, type Page, watchCutscenesMyself } from './support/fixtures';
import { answer, askedWord, finishLesson, playLesson, prompt, tileFor } from './support/lessonSteps';

// The animation pass, part 2 (Dec 1): the Alphabet Finale unlock, the streak ignition, the Barya coins and the
// milestone spotlight. Each plays once, when what it celebrates happens; the page's fake clock steps their beats.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pauseClock = async (page: Page) => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100);
const centre = (box: { x: number; y: number; width: number; height: number } | null) => ({ x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 });
const TODAY = '2026-11-25';

/** A record with the A–M Boss Fight won and every N–Z lesson done (its fight open), already active today. */
async function seed(page: Page, record: Record<string, unknown> = {}) {
  await page.clock.install({ time: new Date(`${TODAY}T09:00:00`) });
  const base = {
    v: 1,
    lessons: { 'alphabet-a-m': [1, 2, 3], 'alphabet-n-z': [1, 2, 3] },
    cleared: ['alphabet-a-m'],
    signs: {},
    streak: { current: 1, best: 1, last: TODAY },
    speedrunBest: { timed: 0, relaxed: 0 },
    barya: 0,
    items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
    daily: { day: TODAY, barya: 0, reviewed: false },
    ...record,
  };
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, base);
}

/** Wins the open module's Boss Fight by card picks and letter tiles (Relaxed timing). */
async function winBossFight(page: Page) {
  await button(page, 'Start Boss Fight').click();
  await page.getByLabel('Relaxed timing (no timer)').check();
  await button(page, 'Start Boss Fight').click();
  for (let hit = 0; hit < 10; hit++) {
    await expect(prompt(page)).toBeVisible();
    const text = (await prompt(page).textContent()) ?? '';
    if (text.startsWith('Fingerspell')) {
      for (const letter of await askedWord(page)) await tileFor(page, letter).click();
    } else {
      if (text.startsWith('Sign “')) await button(page, 'No camera? Pick instead').click();
      await answer(page, true);
    }
  }
  await expect(page.getByRole('heading', { level: 3, name: 'Boss defeated' })).toBeVisible();
}

const finaleShow = (page: Page) => page.locator('.finale-unlock');
const finaleStop = (page: Page) => page.locator('.finale-stop');

test.describe('Alphabet Finale unlock', () => {
  test('winning the second alphabet Boss Fight plays it once on the home path: the padlock bursts and the trophy lands on its stop', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await seed(page);
    await page.goto('/?module=alphabet-n-z');
    await winBossFight(page);
    await page.keyboard.press('Escape'); // back to the module page: the Finale stop is on the home path
    await expect(finaleShow(page)).toHaveCount(0);
    await watchCutscenesMyself(page);
    await pauseClock(page);
    await button(page, 'Home').click();
    await expect(finaleShow(page)).toHaveAttribute('data-beat', 'ENTER');
    await expect(finaleShow(page).getByText('Alphabet Finale', { exact: true })).toBeVisible();
    await expect(finaleStop(page).locator('.stop-seal')).toBeVisible(); // padlocked under the scrim
    await page.clock.runFor(1100);
    await expect(finaleShow(page)).toHaveAttribute('data-beat', 'UNLOCK');
    await expect(finaleShow(page).getByText('Alphabet Finale Unlocked', { exact: true })).toBeVisible();
    await expect(finaleShow(page).getByText('Sign all 26 letters A–Z', { exact: true })).toBeVisible();
    await expect(finaleShow(page).getByRole('status')).toHaveText('Alphabet Finale unlocked: sign all 26 letters, A to Z.');
    await page.clock.runFor(1000);
    await expect(finaleShow(page)).toHaveAttribute('data-beat', 'FLY');
    const trophy = finaleShow(page).locator('.unlock-trophy');
    const node = button(page, 'Start Alphabet Finale');
    await expect
      .poll(async () => {
        const [a, b] = [centre(await trophy.boundingBox()), centre(await node.boundingBox())];
        return Math.hypot(a.x - b.x, a.y - b.y);
      })
      .toBeLessThan(4);
    await page.clock.runFor(850);
    await expect(finaleShow(page)).toHaveAttribute('data-beat', 'IMPACT');
    await expect(finaleStop(page)).toHaveClass(/fx-lit/);
    await expect(finaleStop(page).locator('.stop-seal')).toHaveCount(0);
    await expect(finaleStop(page).locator('.finale-ripple')).toBeAttached();
    await page.clock.runFor(400);
    await expect(finaleShow(page)).toHaveCount(0);
    await expect(node).toBeEnabled();
    // Once: the home page again shows the open stop and no show.
    await button(page, 'Games').click();
    await button(page, 'Home').click();
    await expect(node).toBeEnabled();
    await expect(finaleStop(page)).not.toHaveClass(/fx-/);
    await expect(finaleShow(page)).toHaveCount(0);
  });

  test('Escape skips it and stays home; a home page that opens with the Finale already open plays nothing', async ({ page }) => {
    await seed(page);
    await page.goto('/?module=alphabet-n-z');
    await winBossFight(page);
    await page.keyboard.press('Escape');
    await watchCutscenesMyself(page);
    await button(page, 'Home').click();
    await expect(finaleShow(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(finaleShow(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Learning Path' })).toBeVisible();
    await expect(button(page, 'Start Alphabet Finale')).toBeEnabled();
    await page.reload(); // a fresh visit: the Finale was already open
    await expect(button(page, 'Start Alphabet Finale')).toBeEnabled();
    await expect(finaleShow(page)).toHaveCount(0);
  });
});

const YESTERDAY = '2026-11-24';
test.describe('Daily streak ignition', () => {
  test("the day's first lesson lights it once: 4 rolls over to 5, today is checked in, and the Boss Fight unlock waits for Continue", async ({ page }) => {
    await seed(page, { lessons: {}, cleared: [], streak: { current: 4, best: 4, last: YESTERDAY }, daily: { day: YESTERDAY, barya: 0, reviewed: false } });
    await page.goto('/?module=everyday-greetings');
    await watchCutscenesMyself(page);
    await playLesson(page, 1);
    await pauseClock(page);
    await button(page, 'Back to lessons').click();
    const ignition = page.getByRole('dialog', { name: '5-day streak!' });
    await expect(ignition).toBeVisible();
    await expect(ignition.getByRole('button', { name: 'Continue' })).toBeFocused();
    await expect(ignition.locator('.odo-reel')).toHaveText('45'); // the old count over the new one, rolled to the new
    await expect(ignition.locator('.weekly-days li').nth(2)).toHaveClass(/is-stamp/); // Wednesday, today
    await expect(ignition.locator('.weekly-days li.is-active')).toHaveCount(3);
    await expect(ignition.getByText('Ang init! Tuloy-tuloy lang, balik ka bukas.', { exact: true })).toBeVisible();
    // The Boss Fight this lesson opened waits, still padlocked, for the streak.
    await expect(page.locator('.boss-unlock')).toHaveCount(0);
    await expect(page.locator('.path-stop.is-big .stop-seal')).toBeAttached();
    await ignition.getByRole('button', { name: 'Continue' }).click();
    await expect(ignition).toHaveCount(0);
    await expect(page.locator('.boss-unlock')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.boss-unlock')).toHaveCount(0);
    await expect(button(page, 'Start Lesson 1')).toBeFocused(); // focus came back where it was
    // Once a day: today's next lesson lights nothing.
    await page.clock.resume();
    await finishLesson(page, 1);
    await expect(page.getByRole('heading', { level: 2, name: 'Everyday Greetings' })).toBeVisible();
    await expect(page.locator('dialog.spotlight')).toHaveCount(0);
  });

  test('a new streak says it started; Escape closes it and stays on the page (Classroom Mode words)', async ({ page }) => {
    await seed(page, { lessons: {}, cleared: [], streak: { current: 0, best: 0, last: null }, daily: { day: null, barya: 0, reviewed: false } });
    await page.goto('/?module=alphabet-a-m');
    await button(page, 'Classroom Mode').click();
    await watchCutscenesMyself(page);
    await finishLesson(page, 1);
    const ignition = page.getByRole('dialog', { name: 'Streak started: 1 day!' });
    await expect(ignition).toBeVisible();
    await expect(ignition.getByText('Your streak has started. Come back tomorrow to keep it going.', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ignition).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'FSL Alphabet: A–M' })).toBeVisible();
  });
});

const chip = (page: Page) => page.getByRole('button', { name: /Barya — open the Sari-Sari Store$/ });
test.describe('Barya coins', () => {
  test('Barya earned in a lesson fly into the header chip, which counts up; the coins never block the page', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await seed(page, { lessons: {}, cleared: [] }); // already active today: no streak ignition first
    await page.goto('/?module=alphabet-a-m');
    await watchCutscenesMyself(page);
    await playLesson(page, 1);
    await pauseClock(page);
    await button(page, 'Back to lessons').click();
    const earned = Number(/^(\d+) Barya/.exec((await chip(page).getAttribute('aria-label'))!)![1]);
    expect(earned).toBeGreaterThan(0);
    const flight = page.locator('.coin-flight');
    await expect(flight).toHaveAttribute('data-beat', 'FLY');
    await expect(flight.locator('.coin')).toHaveCount(4);
    await expect(flight).toHaveCSS('pointer-events', 'none');
    await expect(chip(page)).toHaveText('0'); // the old count until the coins land
    await page.clock.runFor(760);
    await expect(flight).toHaveAttribute('data-beat', 'TICK');
    await expect(chip(page)).toHaveClass(/is-bump/);
    await page.clock.runFor(450);
    await expect(flight).toHaveCount(0);
    await expect(chip(page)).toHaveText(String(earned));
  });

  test('with reduced motion no coins fly: the chip shows the new total', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, { lessons: {}, cleared: [] });
    await page.goto('/?module=alphabet-a-m');
    await finishLesson(page, 1);
    await expect(page.locator('.coin-flight')).toHaveCount(0);
    const earned = Number(/^(\d+) Barya/.exec((await chip(page).getAttribute('aria-label'))!)![1]);
    await expect(chip(page)).toHaveText(String(earned));
  });
});

test.describe('Milestone spotlight', () => {
  test("a module's first Boss Fight win: the module, its stats and the placeholder medal, over a sunburst; Continue shows the result; a later win shows none", async ({ page }) => {
    await seed(page);
    await page.goto('/?module=alphabet-n-z');
    await watchCutscenesMyself(page);
    await winBossFight(page); // the spotlight opens over the result
    const spotlight = page.getByRole('dialog', { name: 'FSL Alphabet: N–Z' });
    await expect(spotlight).toBeVisible();
    await expect(spotlight.getByText('Module cleared', { exact: true })).toBeVisible();
    await expect(spotlight.getByText('Boss defeated in 10 prompts · 3 of 3 lives left', { exact: true })).toBeVisible();
    await expect(spotlight.locator('.medal-placeholder')).toBeVisible();
    await expect(spotlight.locator('.sunburst')).toBeVisible();
    await expect(spotlight.getByRole('button', { name: 'Continue' })).toBeFocused();
    await page.keyboard.press('Escape'); // closes the spotlight only
    await expect(spotlight).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 3, name: 'Boss defeated' })).toBeFocused();
    await page.keyboard.press('Escape');
    await winBossFight(page); // the module is cleared now: no spotlight
    await expect(page.locator('dialog.spotlight')).toHaveCount(0);
  });
});
