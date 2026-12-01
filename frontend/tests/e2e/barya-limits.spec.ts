import { answerCameraOfferMyself, expect, test, type Page } from './support/fixtures';
import { answer, cont, finishLesson, prompt } from './support/lessonSteps';

// Barya limits: at most 50 a day from every source, replays and repeated wins pay less, a new day starts from 0.
// Seeded record + fake clock; the streak is seeded as already active today so the +5 new-day bonus stays out of the sums.
const TODAY = '2026-11-23';
const home = (page: Page) => page.getByRole('region', { name: 'Your progress' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tile = (barya: number, earned: number) => `Barya: ${barya} (play coins, no real money) · Earned today: ${earned} of 50`;

async function openOn(page: Page, { day = TODAY, barya = 0, earned = 0, extra = {} }: { day?: string; barya?: number; earned?: number; extra?: object } = {}) {
  await page.clock.setFixedTime(new Date(`${day}T09:00:00`));
  const record = {
    v: 1,
    lessons: {},
    cleared: [],
    signs: {},
    streak: { current: 1, best: 1, last: TODAY },
    speedrunBest: { timed: 0, relaxed: 0 },
    barya,
    items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
    daily: { day: TODAY, barya: earned, reviewed: false },
    ...extra,
  };
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
  await page.goto('/');
}

const saved = async (page: Page) => JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!);

/** A Relaxed Boss Fight won by card picks ("sign it" prompts switched to their card pick). */
async function winBoss(page: Page) {
  await page.goto('/?module=everyday-greetings');
  await button(page, 'Start Boss Fight').click();
  await page.getByLabel('Relaxed timing (no timer)').check();
  await button(page, 'Start Boss Fight').click();
  for (let hit = 0; hit < 10; hit++) {
    await expect(prompt(page)).toBeVisible();
    if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) await button(page, 'No camera? Pick instead').click();
    await answer(page, true);
  }
  await expect(page.getByRole('heading', { level: 3, name: 'Boss defeated' })).toBeFocused();
}

test.describe('Barya limits', () => {
  test('the home tile counts what was earned today: fresh, partway and at the cap', async ({ page }) => {
    await openOn(page);
    await expect(home(page)).toContainText(tile(0, 0));
    await page.evaluate(() => localStorage.setItem('handson.progress', JSON.stringify({ ...JSON.parse(localStorage.getItem('handson.progress') ?? '{}'), barya: 80, daily: { day: '2026-11-23', barya: 30, reviewed: false } })));
    await page.reload();
    await expect(home(page)).toContainText(tile(80, 30));
    await page.evaluate(() => localStorage.setItem('handson.progress', JSON.stringify({ ...JSON.parse(localStorage.getItem('handson.progress') ?? '{}'), daily: { day: '2026-11-23', barya: 50, reviewed: false } })));
    await page.reload();
    await expect(home(page)).toContainText(tile(80, 50));
  });

  test('at 49 of 50 a lesson pays only 1, and a quiz, a review and a boss win then pay nothing', async ({ page }) => {
    await openOn(page, { barya: 49, earned: 49 });
    await expect(home(page)).toContainText(tile(49, 49));
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1); // would pay 10
    await page.goto('/');
    await expect(home(page)).toContainText(tile(50, 50));

    await page.goto('/?module=everyday-greetings');
    await button(page, 'Start Module quiz').click();
    for (let n = 0; n < 3; n++) {
      await answer(page, true); // 3 right answers would pay 3
      await cont(page).click();
    }
    await winBoss(page); // would pay 30
    await page.goto('/');
    await answerCameraOfferMyself(page);
    await button(page, 'Start Daily Review').click(); // would pay 5
    await button(page, 'Continue without the camera').click();
    for (let n = 0; n < 3; n++) {
      await answer(page, true);
      await cont(page).click();
    }
    await expect(page.getByRole('status').filter({ hasText: 'correct' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(home(page)).toContainText(tile(50, 50));
    expect(await saved(page)).toMatchObject({ barya: 50, daily: { day: TODAY, barya: 50, reviewed: true } });
  });

  test('the next local day starts again from 0 of 50, with the new-day bonus and a lesson paying in full', async ({ page }) => {
    await openOn(page, { day: '2026-11-24', barya: 50, earned: 50 }); // yesterday's cap is spent; it is now the 24th
    await expect(home(page)).toContainText(tile(50, 0));
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await page.goto('/');
    await expect(home(page)).toContainText(tile(65, 15)); // +5 first activity of the day, +10 lesson
  });

  test('a lesson pays 10 the first time and its Practice 5; a boss win pays 30 and then 10', async ({ page }) => {
    await openOn(page);
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await page.goto('/');
    await expect(home(page)).toContainText(tile(10, 10));
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1); // played again: its Practice stage
    await page.goto('/');
    await expect(home(page)).toContainText(tile(15, 15));
    await winBoss(page); // first win
    await page.goto('/');
    await expect(home(page)).toContainText(tile(45, 45));
    await winBoss(page); // won again
    await page.goto('/');
    await expect(home(page)).toContainText(tile(50, 50)); // +10, not +30 (capped at 50)
  });
});
