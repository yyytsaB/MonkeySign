import { answerCameraOfferMyself, expect, test, type Page, answerBossOfferWithout, answerSpeedrunOfferWithout } from './support/fixtures';
import { tabTo } from './support/keyboard';
import { answer, askedSign, choicesOf, cont, finishLesson, prompt, signs, status, tileFor } from './support/lessonSteps';

// The saved record holds only allow-listed, non-personal fields; keyboard-only use of the progress controls.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const record = async (page: Page) => JSON.parse((await page.evaluate(() => window.localStorage.getItem('handson.progress')))!) as Record<string, unknown>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const signIds = new Set(signs.map((s) => s.id));
const moduleSlugs = new Set(['alphabet-a-m', 'alphabet-n-z', 'everyday-greetings', 'common-phrases']);

test('after lessons, a quiz, both games and a review, the record holds only allow-listed fields (no PII)', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
  await page.goto('/?module=everyday-greetings');
  await finishLesson(page, 1);
  await button(page, 'Start Module quiz').click();
  for (let n = 0; n < 3; n++) {
    await answer(page, true);
    await cont(page).click();
  }
  await page.keyboard.press('Escape');
  await button(page, 'Start Boss Fight').click();
  await button(page, 'Start Boss Fight').click();
  await answerBossOfferWithout(page);
  if (/^Sign “/.test((await prompt(page).textContent()) ?? '')) await button(page, 'No camera? Pick instead').click();
  await answer(page, false);
  await page.goto('/');
  await button(page, 'Open Fingerspell Speedrun').click();
  await button(page, 'Start Speedrun').click();
  await answerSpeedrunOfferWithout(page);
  const word = /“(.+)”/.exec((await page.locator('#speedrun-word').textContent()) ?? '')![1];
  await tileFor(page, word[0]).click();
  await page.clock.runFor(61_000);
  await page.keyboard.press('Escape');
  await answerCameraOfferMyself(page);
  await button(page, 'Start Daily Review').click();
  await button(page, 'Continue without the camera').click();
  await answer(page, true);

  const saved = await record(page);
  expect(Object.keys(saved).sort()).toEqual(['achievements', 'alphabetRun', 'barya', 'cleared', 'daily', 'items', 'lessons', 'nickname', 'signs', 'speedrunBest', 'stages', 'streak', 'v', 'xp']);
  expect(saved.xp).toEqual(expect.any(Number));
  expect(Object.keys(saved.achievements as object).sort()).toEqual(['bossFlawlessWins', 'bossLossStreak', 'maxBossLossStreak', 'powerupsUsed']);
  expect(saved.nickname).toBeNull(); // the one personal field stays empty unless the learner signs a nickname
  expect(saved.daily).toEqual({ day: '2026-11-23', barya: expect.any(Number), reviewed: false }); // the review was not finished
  expect(saved.barya).toEqual(expect.any(Number));
  expect(Object.keys(saved.items as object).sort()).toEqual(['BROWNOUT_PASS', 'KAPE', 'PAMATO', 'PANDESAL']);
  expect(saved.v).toBe(1);
  for (const [slug, numbers] of Object.entries(saved.lessons as Record<string, unknown>)) {
    expect(moduleSlugs).toContain(slug);
    expect((numbers as unknown[]).every((n) => Number.isInteger(n))).toBe(true);
  }
  for (const slug of saved.cleared as unknown[]) expect(moduleSlugs).toContain(slug);
  const signEntries = Object.entries(saved.signs as Record<string, Record<string, unknown>>);
  expect(signEntries.length).toBeGreaterThan(0);
  for (const [id, entry] of signEntries) {
    expect(signIds).toContain(id);
    expect(Object.keys(entry).sort()).toEqual(['due', 'm', 'seen']);
    expect(entry.m).toEqual(expect.any(Number));
    expect(entry.seen).toMatch(DATE);
    expect(entry.due).toMatch(DATE);
  }
  expect(saved.streak).toEqual({ current: 1, best: 1, last: '2026-11-23' });
  expect(saved.speedrunBest).toEqual({ timed: 1, relaxed: 0 });
  expect(JSON.stringify(saved).length).toBeLessThan(4000); // small: no frames, no free text
});

for (const theme of ['standard', 'high-contrast'] as const) {
  test(`keyboard only (${theme}): home progress -> Daily Review -> Escape -> Settings -> Clear Device Progress`, async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1); // setup; the keyboard part follows
    await page.goto('/');
    if (theme === 'high-contrast') {
      await tabTo(page, button(page, 'High contrast'));
      await page.keyboard.press('Enter');
    }
    await answerCameraOfferMyself(page);
    await tabTo(page, button(page, 'Start Daily Review'));
    await page.keyboard.press('Enter');
    await tabTo(page, button(page, 'Continue without the camera'));
    await page.keyboard.press('Enter');
    await expect(prompt(page)).toBeFocused();
    const sign = await askedSign(page);
    await tabTo(page, choicesOf(page).filter({ hasText: sign.englishMeaning }).or(choicesOf(page).filter({ has: page.getByRole('img', { name: new RegExp(`of ${sign.englishMeaning}\b`) }) })).first());
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText('Correct');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Start Daily Review')).toBeFocused();
    await tabTo(page, button(page, 'Settings'));
    await page.keyboard.press('Enter');
    await tabTo(page, button(page, 'Clear Device Progress'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Cancel')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(button(page, 'Yes, clear it')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(button(page, 'Clear Device Progress')).toBeFocused();
    await expect(page.getByText('Progress cleared on this device', { exact: true })).toBeVisible();
    await tabTo(page, button(page, 'Home'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Start Daily Review')).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
  });
}
