import { answerSpeedrunOfferWithout, expect, test, type Page } from './support/fixtures';
import { tabTo } from './support/keyboard';
import { lowContrast, smallTargets } from './support/a11yMeasure';
import { prepare, SCREENS, widestOverflow } from './support/screens';

// Accessibility audit (M5, automated part), on every screen in both themes: interactive targets are at least 44 px,
// and text contrast is at least 4.5:1 in the standard theme and 7:1 in high contrast (large text 3:1 and 4.5:1).
// Colours belong to the Figma pass (M4c): a standard-theme contrast failure is recorded with test.fixme, never "fixed"
// here. The high-contrast theme is a non-negotiable, so it is never fixme'd.
const THEMES = [
  { theme: 'standard', normal: 4.5, large: 3 },
  { theme: 'high-contrast', normal: 7, large: 4.5 },
] as const;

/** Standard-theme screens that fail contrast today (found by this audit, Nov 23, 2026). Colours are M4c's job. */
const CONTRAST_FIXME_M4C = new Set<string>([]);

for (const { theme, normal, large } of THEMES) {
  test.describe(`${theme}`, () => {
    for (const screen of SCREENS) {
      test(`${screen.name}: every target is at least 44 px (labels measured for checkboxes)`, async ({ page }) => {
        await prepare(page, theme);
        await screen.open(page);
        const { failures } = await smallTargets(page, 44);
        expect(failures, JSON.stringify(failures, null, 1)).toEqual([]);
      });

      test(`${screen.name}: text contrast is at least ${normal}:1 (large text ${large}:1)`, async ({ page }) => {
        test.fixme(theme === 'standard' && CONTRAST_FIXME_M4C.has(screen.name), 'colours are fixed in the Figma pass (M4c)');
        await prepare(page, theme);
        await screen.open(page);
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
        const { failures } = await lowContrast(page, normal, large);
        expect(failures, JSON.stringify(failures, null, 1)).toEqual([]);
      });
    }
  });
}

// Phones (390 px): the header's stats lose their capsules there, so their text must hold up on the bare header too.
for (const { theme, normal, large } of THEMES) {
  test(`${theme} on a phone: the home page's header and banner keep their text contrast`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page, theme);
    await page.goto('/');
    await expect(page.locator('.app-header')).toBeVisible();
    const { failures } = await lowContrast(page, normal, large);
    expect(failures, JSON.stringify(failures, null, 1)).toEqual([]);
  });
}

// --- Zoom and keyboard (Slice 11) -----------------------------------------------------------------------------------
// 200% browser zoom on a 1280x960 window leaves 640x480 CSS pixels, so that viewport stands in for 200% zoom
// (WCAG 1.4.10 reflow): no sideways scrolling, and the keyboard can still reach the control that leaves each screen.
test.describe('200% zoom (a 640x480 viewport)', () => {
  for (const screen of SCREENS) {
    test(`${screen.name}: reflows without sideways scrolling and its way out is reachable by Tab`, async ({ page }) => {
      await page.setViewportSize({ width: 640, height: 480 });
      await prepare(page);
      await screen.open(page);
      const overflow = await widestOverflow(page);
      expect(overflow, overflow).toBe('');
      await tabTo(page, screen.primary(page));
      await expect(screen.primary(page)).toBeInViewport();
    });
  }
});

test.describe('focus in high contrast', () => {
  const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

  test('Escape from the Boss Fight start screen returns focus to Start Boss Fight', async ({ page }) => {
    await prepare(page, 'high-contrast');
    await page.goto('/?module=everyday-greetings');
    await button(page, 'Start Boss Fight').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Boss Fight — Everyday Greetings' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Start Boss Fight')).toBeFocused();
  });

  test('the Speedrun result takes focus, and Escape returns it to Open Fingerspell Speedrun', async ({ page }) => {
    await prepare(page, 'high-contrast');
    await page.goto('/');
    await button(page, 'Open Fingerspell Speedrun').click();
    await button(page, 'Start Speedrun').click();
    await answerSpeedrunOfferWithout(page);
    await page.clock.runFor(61_000);
    await expect(page.getByRole('heading', { level: 3, name: 'Speedrun result' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Open Fingerspell Speedrun')).toBeFocused();
  });

  test('Cancel on the Clear Device Progress question returns focus to the Clear button and keeps the progress', async ({ page }) => {
    await prepare(page, 'high-contrast');
    await page.goto('/');
    await button(page, 'Settings').click(); // device progress lives in Settings
    await button(page, 'Clear Device Progress').click();
    await expect(button(page, 'Cancel')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(button(page, 'Clear Device Progress')).toBeFocused();
    expect(await page.evaluate(() => localStorage.getItem('handson.progress'))).not.toBeNull();
  });

  test('high contrast stays on while walking through every screen', async ({ page }) => {
    test.setTimeout(60_000); // one test opens every screen (about 30 of them)
    await prepare(page, 'high-contrast');
    for (const screen of SCREENS) {
      await screen.open(page);
      expect(await page.evaluate(() => document.documentElement.dataset.theme), screen.name).toBe('high-contrast');
      if (!screen.standalone) await expect(button(page, 'High contrast')).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('Skip to main content is the first keyboard stop on Home and moves focus into main', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content', exact: true });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('Signing hand preference in Settings persists across reload and applies in Practice', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    await button(page, 'Settings').click();
    const group = page.getByRole('radiogroup', { name: 'Signing hand' });
    await expect(group.getByRole('radio', { name: 'Right hand' })).toBeChecked();
    await group.getByRole('radio', { name: 'Left hand' }).click();
    await expect(group.getByRole('radio', { name: 'Left hand' })).toBeChecked();
    await page.reload();
    await button(page, 'Settings').click();
    await expect(page.getByRole('radiogroup', { name: 'Signing hand' }).getByRole('radio', { name: 'Left hand' })).toBeChecked();
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await expect(button(page, 'Practice with left hand')).toHaveAttribute('aria-pressed', 'true');
  });
});
