// Keyboard-only E2E helper: reach controls the way a keyboard user does.
import { expect, type Locator, type Page } from '@playwright/test';

/** Presses Tab (never the mouse) until `target` has focus. */
export async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i++) {
    if ((await target.count()) > 0 && (await target.evaluate((el) => el === document.activeElement).catch(() => false))) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}
