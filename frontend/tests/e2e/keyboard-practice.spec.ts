import { expect, test, type Locator, type Page } from '@playwright/test';
import { framed, injectLandmarks, letterA, observations } from './support/practiceFixtures';

const matching = observations(6, framed(letterA));
const PROTOTYPE_MATCH = 'Prototype match complete — not a verified FSL result';

/** Presses Tab (never the mouse) until `target` has focus. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('keyboard-only practice', () => {
  test('open, enable, retry, self-check, self-rate, retry and Escape keep focus on what comes next', async ({ page }) => {
    await injectLandmarks(page, matching);
    await page.goto('/');
    await tabTo(page, button(page, 'Open FSL Alphabet: A–M'));
    await page.keyboard.press('Enter');
    await tabTo(page, button(page, 'Practice Letter A'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Practice Letter A' })).toBeFocused();

    // Enable: the button goes away once the camera runs, so focus moves to the practice mode heading.
    await tabTo(page, button(page, 'Enable camera'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(page.getByRole('heading', { level: 3, name: 'Static Pose' })).toBeFocused();

    await tabTo(page, button(page, 'Retry'));
    await page.keyboard.press('Enter');
    await expect(page.getByText('Phase: IDLE', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Static Pose' })).toBeFocused();

    await tabTo(page, button(page, 'Switch to Self-Check Mode (No Camera)'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 3, name: 'Camera-Free Self-Check Mode' })).toBeFocused();

    await tabTo(page, button(page, 'I practiced this reference'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText('Self-check attempt complete — self-reported');
    await expect(button(page, 'Retry')).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(button(page, 'I practiced this reference')).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Camera-Free Self-Check Mode' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(button(page, 'Practice Letter A')).toBeFocused();
  });

  test('Back to references works from the keyboard and returns to the Practice button', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await tabTo(page, button(page, 'Practice Letter B'));
    await page.keyboard.press('Enter');
    await tabTo(page, button(page, 'Back to references'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Practice Letter B')).toBeFocused();
  });

  test('captions and written feedback stay available in high contrast', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await tabTo(page, button(page, 'High contrast'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'High contrast')).toHaveAttribute('aria-pressed', 'true');
    await tabTo(page, button(page, 'Practice Hello'));
    await page.keyboard.press('Enter');
    await expect(page.locator('video track[kind="captions"]')).toHaveCount(1);
    await tabTo(page, button(page, 'I need more practice'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).not.toHaveText('');
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('high-contrast');
  });
});
