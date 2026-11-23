import { expect, test } from '@playwright/test';
import { lowContrast, smallTargets } from './support/a11yMeasure';
import { prepare, SCREENS } from './support/screens';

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
