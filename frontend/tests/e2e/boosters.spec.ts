import { expect, test, type Page } from './support/fixtures';
import { answer, finishLesson, prompt, status } from './support/lessonSteps';
import { seedMathRandom } from './support/seededRandom';

// Boss Fight boosters from the Sari-Sari Store (single use): only owned ones are offered, Relaxed timing has no use
// for Kape, ticked ones are used up when the fight starts, unticked ones stay owned. (Pandesal alone: store.spec.ts.)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const KAPE = 'Use 3-in-1 Kape: +5 seconds on every prompt of one Boss Fight. (you have 1)';
const PANDESAL = 'Use Pandesal: One extra life in one Boss Fight. (you have 1)';
const PAMATO = 'Use Pamato: Double damage in one Boss Fight. (you have 1)';
const saved = async (page: Page) => JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!);

/** Opens the fight screen of Everyday Greetings (its lesson done) with these items owned; the fake clock stands still. */
async function atFightScreen(page: Page, items: Record<string, number>) {
  const record = { v: 1, lessons: {}, cleared: [], signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 0, relaxed: 0 }, barya: 0, items };
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
  await seedMathRandom(page, 1);
  await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
  await page.goto('/?module=everyday-greetings');
  await finishLesson(page, 1);
  await button(page, 'Start Boss Fight').click();
}

/** The prompt's timer text: 10 s (20 s to sign it to the camera), plus 5 s with Kape; a sign-it prompt is first made a card pick. */
async function expectTimer(page: Page, extra: number) {
  await expect(prompt(page)).toBeVisible();
  const signIt = /^Sign “/.test((await prompt(page).textContent()) ?? '');
  if (signIt) await button(page, 'No camera? Pick instead').click();
  await expect(page.getByText(`Time left: ${(signIt ? 20 : 10) + extra} s`, { exact: true })).toBeVisible();
}

const ALL = { BROWNOUT_PASS: 1, KAPE: 1, PANDESAL: 1, PAMATO: 1 };

test.describe('Boss Fight boosters', () => {
  test('only owned boosters are offered, and Kape is switched off in Relaxed timing', async ({ page }) => {
    await atFightScreen(page, { BROWNOUT_PASS: 2, KAPE: 1, PANDESAL: 1, PAMATO: 0 });
    await expect(page.locator('legend')).toHaveText('Boosters from the Sari-Sari Store (each is used up once)');
    await expect(page.getByLabel(KAPE)).toBeEnabled();
    await expect(page.getByLabel(PANDESAL)).toBeEnabled();
    await expect(page.getByLabel(/Pamato/)).toHaveCount(0); // not owned
    await expect(page.getByLabel(/Brownout/)).toHaveCount(0); // a streak item, never a booster
    await page.getByLabel(KAPE).check();
    await page.getByLabel('Relaxed timing (no timer)').check();
    await expect(page.getByLabel(`${KAPE} — no timer in Relaxed timing`)).toBeDisabled();
    await expect(page.getByLabel(`${KAPE} — no timer in Relaxed timing`)).not.toBeChecked();
    await expect(page.getByLabel(PANDESAL)).toBeEnabled();
    await page.getByLabel('Relaxed timing (no timer)').uncheck();
    await expect(page.getByLabel(KAPE)).toBeEnabled();
  });

  test('all three ticked: 4 lives, +5 s on every prompt, 20 damage a hit; each is used up, the Brownout Pass is not', async ({ page }) => {
    await atFightScreen(page, ALL);
    await page.getByLabel(KAPE).check();
    await page.getByLabel(PANDESAL).check();
    await page.getByLabel(PAMATO).check();
    await button(page, 'Start Boss Fight').click();
    await expect(page.getByText('Boss HP: 100 of 100 · Lives: 4 of 4', { exact: true })).toBeVisible();
    await expect(page.getByText('Boosters: 3-in-1 Kape, Pandesal, Pamato', { exact: true })).toBeVisible();
    await expectTimer(page, 5);
    await answer(page, true);
    await expect(status(page)).toHaveText('Hit! The boss loses 20 HP');
    await expect(page.getByText('Boss HP: 80 of 100 · Lives: 4 of 4', { exact: true })).toBeVisible();
    await expectTimer(page, 5); // every prompt, not only the first
    expect((await saved(page)).items).toEqual({ BROWNOUT_PASS: 1, KAPE: 0, PANDESAL: 0, PAMATO: 0 });
  });

  test('nothing ticked: nothing is used, a plain fight, and the boosters are offered again next time', async ({ page }) => {
    await atFightScreen(page, ALL);
    await button(page, 'Start Boss Fight').click();
    await expect(page.getByText('Boss HP: 100 of 100 · Lives: 3 of 3', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Boosters:/)).toHaveCount(0);
    await expectTimer(page, 0);
    await answer(page, true);
    await expect(status(page)).toHaveText('Hit! The boss loses 10 HP');
    expect((await saved(page)).items).toEqual(ALL);
    await page.keyboard.press('Escape');
    await button(page, 'Start Boss Fight').click();
    for (const label of [KAPE, PANDESAL, PAMATO]) await expect(page.getByLabel(label)).toBeVisible();
  });

  test('only the ticked boosters are used up', async ({ page }) => {
    await atFightScreen(page, ALL);
    await page.getByLabel(PAMATO).check();
    await button(page, 'Start Boss Fight').click();
    await expect(page.getByText('Boosters: Pamato', { exact: true })).toBeVisible();
    await expect(page.getByText('Boss HP: 100 of 100 · Lives: 3 of 3', { exact: true })).toBeVisible(); // no Pandesal
    await expectTimer(page, 0); // no Kape
    expect((await saved(page)).items).toEqual({ BROWNOUT_PASS: 1, KAPE: 1, PANDESAL: 1, PAMATO: 0 });
  });
});
