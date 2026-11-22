import { expect, test, type Page } from '@playwright/test';
import { answer, finishLesson, prompt, status } from './support/lessonSteps';

// The Boss Fight's 10 s prompt timer is driven with Playwright's fake clock: no real waits.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const startBoss = (page: Page) => button(page, 'Start Boss Fight');
const health = (page: Page) => page.getByText(/^Boss HP: /);

async function unlockGreetings(page: Page) {
  await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
  await page.goto('/?module=everyday-greetings');
  await expect(startBoss(page)).toBeDisabled();
  await expect(page.getByText('Locked — finish every lesson of this module first', { exact: true })).toBeVisible();
  await finishLesson(page, 1);
  await expect(startBoss(page)).toBeEnabled();
  await startBoss(page).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Boss Fight — Everyday Greetings' })).toBeFocused();
}

test.describe('Boss Fight (card pick, session only)', () => {
  test('unlocks after every lesson; ten right answers defeat the boss, by keyboard focus order', async ({ page }) => {
    await unlockGreetings(page);
    await page.getByLabel('Relaxed timing (no timer)').check();
    await startBoss(page).click();
    await expect(health(page)).toHaveText('Boss HP: 100 of 100 · Lives: 3 of 3');
    await expect(page.getByText(/^Time left/)).toHaveCount(0); // relaxed: no timer
    for (let hit = 1; hit <= 10; hit++) {
      await expect(prompt(page)).toBeFocused();
      await answer(page, true);
      if (hit < 10) {
        await expect(status(page)).toHaveText('Hit! The boss loses 10 HP');
        await expect(health(page)).toHaveText(`Boss HP: ${100 - hit * 10} of 100 · Lives: 3 of 3`);
      }
    }
    await expect(page.getByRole('heading', { level: 3, name: 'Boss defeated' })).toBeFocused();
    await expect(status(page)).toHaveText('Boss defeated — module cleared in 10 prompts (prototype; not saved yet)');
  });

  test('a wrong answer names the right sign and costs a life', async ({ page }) => {
    await unlockGreetings(page);
    await startBoss(page).click();
    const correct = await answer(page, false);
    await expect(status(page)).toHaveText(`Missed — the answer was ${correct}. You lose a life`);
    await expect(health(page)).toHaveText('Boss HP: 100 of 100 · Lives: 2 of 3');
  });

  test('three unanswered 10 s prompts end the fight; Retry starts again and Escape returns to Start Boss Fight', async ({ page }) => {
    await unlockGreetings(page);
    await startBoss(page).click();
    await expect(page.getByText('Time left: 10 s', { exact: true })).toBeVisible();
    await page.clock.runFor(10_100);
    await expect(status(page)).toHaveText("Time's up — you lose a life");
    await expect(health(page)).toHaveText('Boss HP: 100 of 100 · Lives: 2 of 3');
    await page.clock.runFor(20_200);
    await expect(page.getByRole('heading', { level: 3, name: 'Out of lives' })).toBeFocused();
    await expect(status(page)).toHaveText('Out of lives — the boss had 100 HP left. Try again!');
    await button(page, 'Retry Boss Fight').click();
    await expect(health(page)).toHaveText('Boss HP: 100 of 100 · Lives: 3 of 3');
    await page.keyboard.press('Escape');
    await expect(startBoss(page)).toBeFocused();
  });
});
