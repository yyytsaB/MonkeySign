import { expect, test, type Page } from '@playwright/test';
import { signs, tileFor, tilesOf, status } from './support/lessonSteps';
import { injectLandmarks, type Frame } from './support/practiceFixtures';

// The Speedrun's clock is driven with Playwright's fake clock: no real 60 s waits.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const word = async (page: Page) => /“(.+)”/.exec((await page.locator('#speedrun-word').textContent()) ?? '')![1];
const timeLeft = (page: Page) => page.getByText(/^Time left: /);
const targetOf = (letter: string) =>
  (signs.find((s) => s.englishMeaning === `Letter ${letter}`) as unknown as { targetPose: { frame: Frame } }).targetPose.frame;

async function openSpeedrun(page: Page) {
  await page.clock.install({ time: new Date('2026-11-22T08:00:00') });
  await page.goto('/');
  await button(page, 'Open Fingerspell Speedrun').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Fingerspell Speedrun' })).toBeFocused();
}

test.describe('Fingerspell Speedrun', () => {
  test('spells by picture tiles: the right letter advances, a wrong one says so, words move on', async ({ page }) => {
    await openSpeedrun(page);
    await button(page, 'Start Speedrun').click();
    await expect(timeLeft(page)).toHaveText('Time left: 60 s');
    const first = await word(page);
    await tilesOf(page).filter({ hasNot: page.getByRole('img', { name: new RegExp(`of Letter ${first[0]}\\b`) }) }).first().click();
    await expect(status(page)).toHaveText('Not the next letter — try again');
    for (const letter of first) await tileFor(page, letter).click();
    await expect(status(page)).toHaveText('Correct');
    await expect(page.locator('#speedrun-word')).toBeFocused(); // a new word: focus moves to it, never lost
    await expect(page.getByText(`Letters signed: ${first.length}`, { exact: false })).toBeVisible();
    await expect(page.locator('#speedrun-word')).not.toHaveText(`Fingerspell “${first}”`);
  });

  test('time-up ends the run with a rank and the prototype label; Play again and Escape work', async ({ page }) => {
    await openSpeedrun(page);
    await button(page, 'Start Speedrun').click();
    const first = await word(page);
    await tileFor(page, first[0]).click();
    await page.clock.runFor(30_000);
    await expect(timeLeft(page)).toHaveText('Time left: 30 s');
    await page.clock.runFor(31_000);
    await expect(page.getByRole('heading', { level: 3, name: 'Speedrun result' })).toBeFocused();
    await expect(status(page)).toHaveText('1 letter signed, 0 words — Baguhan (prototype run, draft word list, not a verified FSL result)');
    await expect(tilesOf(page)).toHaveCount(0);
    await expect(page.getByText('Your best on this device: 1 letter — new best!', { exact: true })).toBeVisible();
    await button(page, 'Play again').click();
    await expect(timeLeft(page)).toHaveText('Time left: 60 s');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Fingerspell Speedrun')).toBeFocused();
  });

  test('Relaxed timing gives 2 minutes and says so in the result', async ({ page }) => {
    await openSpeedrun(page);
    await page.getByLabel('Relaxed timing (2 minutes)').check();
    await button(page, 'Start Speedrun').click();
    await expect(timeLeft(page)).toHaveText('Time left: 120 s');
    await page.clock.runFor(121_000);
    await expect(status(page)).toHaveText(/ — Baguhan \(relaxed timing\) \(prototype run/);
  });

  test('by camera: the clock waits until the camera sees a ready hand, then a signed letter counts', async ({ page }) => {
    await injectLandmarks(page, []);
    await openSpeedrun(page);
    await button(page, 'Start Speedrun').click();
    const first = await word(page);
    await button(page, 'Spell with the camera').click();
    await page.clock.runFor(10_000); // the camera is not on yet: paused
    await expect(timeLeft(page)).toHaveText('Time left: 60 s — paused until the camera sees your hand');
    await button(page, 'Enable camera').click();
    let t = 0;
    await page.evaluate(
      (records) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...records),
      Array.from({ length: 20 }, () => ({ timestampMs: (t += 80), inferenceMs: 20, frame: targetOf(first[0]), handedness: 'RIGHT', luminance: { meanLuminance: 0.6 } })),
    );
    await page.clock.runFor(3_000);
    await expect(status(page)).toHaveText('Correct');
    await expect(page.getByText(/Letters signed: 1$/)).toBeVisible();
  });

  test('in camera mode the tiles are hidden (the paused clock cannot be gamed); "Use the tiles instead" brings them back', async ({ page }) => {
    await injectLandmarks(page, []);
    await openSpeedrun(page);
    await button(page, 'Start Speedrun').click();
    await button(page, 'Spell with the camera').click();
    await expect(tilesOf(page)).toHaveCount(0);
    await expect(timeLeft(page)).toHaveText(/paused until the camera sees your hand/);
    await button(page, 'Use the tiles instead').click();
    await expect(tilesOf(page).first()).toBeVisible();
    await page.clock.runFor(10_000);
    await expect(timeLeft(page)).toHaveText('Time left: 50 s');
  });
});
