import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './support/fixtures';
import { prepare, SCREENS } from './support/screens';

// axe-core scan of every screen in both themes (M5 accessibility audit). Only serious and critical violations fail
// (no rule is switched off globally). axe adds checks the hand-written ones lack: accessible names, roles, ARIA
// use, landmarks and duplicate ids. Colour contrast is also measured in accessibility.spec.ts.
//
// Known exceptions are listed here, one reason each, as "<rule id> | <screen name>". A listed violation is still
// reported in the test output; remove the entry when the cause is fixed. Nothing is listed unless a scan found it.
const KNOWN: Record<string, string> = {};

for (const theme of ['standard', 'high-contrast'] as const) {
  for (const screen of SCREENS) {
    test(`${theme}: ${screen.name} has no serious or critical axe violations`, async ({ page }) => {
      await prepare(page, theme);
      await screen.open(page);
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      const unexpected = serious.filter((v) => !(`${v.id} | ${screen.name}` in KNOWN));
      const summary = unexpected.map((v) => ({
        rule: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.map((n) => `${n.target.join(' ')} — ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`),
      }));
      expect(summary, JSON.stringify(summary, null, 1)).toEqual([]);
    });
  }
}
