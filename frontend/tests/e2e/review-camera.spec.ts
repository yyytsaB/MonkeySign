import { expect, test, type Page } from '@playwright/test';
import { answer, cont, prompt, signs, status } from './support/lessonSteps';
import { injectLandmarks, type Frame } from './support/practiceFixtures';

// Daily Review "sign it": about half of the camera-scorable signs are signed from memory; card pick without a camera.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choice = (page: Page) => page.getByRole('region', { name: 'Camera for this review' });
const signItPrompt = (page: Page) => prompt(page).filter({ hasText: /^Sign “/ });
const targetOf = (meaning: string) =>
  (signs.find((s) => s.englishMeaning === meaning) as unknown as { targetPose: { frame: Frame } }).targetPose.frame;

/** Ten letters met in lessons, each due today (mastery 0). */
async function seedTenLetters(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-23T09:00:00'));
  const letters = signs.filter((s) => s.id.startsWith('alphabet-')).slice(0, 10).map((s) => s.id);
  const record = {
    v: 1,
    lessons: { 'alphabet-a-m': [1, 2] },
    cleared: [],
    signs: Object.fromEntries(letters.map((id) => [id, { m: 0, seen: '2026-11-22', due: '2026-11-23' }])),
    streak: { current: 1, best: 1, last: '2026-11-22' },
    speedrunBest: { timed: 0, relaxed: 0 },
  };
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
}

test.describe('Daily Review with the camera', () => {
  test('without the camera every question is a card pick, "sign it" included', async ({ page }) => {
    await seedTenLetters(page);
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await expect(choice(page)).toContainText('Use the camera in this review?');
    await button(page, 'Continue without the camera').click();
    await expect(choice(page)).toContainText('Camera off for this visit.');
    for (let n = 1; n <= 10; n++) {
      await expect(page.getByText(`Question ${n} of 10`, { exact: true })).toBeVisible();
      await expect(signItPrompt(page)).toHaveCount(0);
      await answer(page, true);
      await cont(page).click();
    }
    await expect(status(page)).toHaveText('10 of 10 correct — prototype review, not a verified FSL result');
  });

  test('with the camera: a "sign it" question is answered by signing; "No camera? Pick instead" falls back', async ({ page }) => {
    await seedTenLetters(page);
    await injectLandmarks(page, []);
    await page.goto('/');
    await button(page, 'Start Daily Review').click();
    await button(page, 'Use the camera').click();
    await expect(choice(page)).toHaveCount(0);
    while ((await signItPrompt(page).count()) === 0) {
      await answer(page, true);
      await cont(page).click();
    }
    const meaning = /“(.+)”/.exec((await prompt(page).textContent()) ?? '')![1];
    await expect(button(page, 'Enable camera')).toHaveCount(0); // started once, at the start
    let t = 0;
    await page.evaluate(
      (records) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...records),
      Array.from({ length: 24 }, () => ({ timestampMs: (t += 80), inferenceMs: 20, frame: targetOf(meaning), handedness: 'RIGHT', luminance: { meanLuminance: 0.6 } })),
    );
    await expect(status(page)).toHaveText('Correct');
    await cont(page).click();
    while ((await signItPrompt(page).count()) === 0) {
      await answer(page, true);
      await cont(page).click();
    }
    await button(page, 'No camera? Pick instead').click();
    await expect(prompt(page)).toHaveText(/^Which picture shows “/);
    await expect(prompt(page)).toBeFocused();
    await answer(page, true);
    await expect(status(page)).toHaveText('Correct');
  });
});
