import { expect, test, type Page } from './support/fixtures';
import { finishLesson } from './support/lessonSteps';

// Brownout Pass across days (fake clock, seeded record): one pass covers one missed day, passes bought after the
// miss never rescue the streak. The record is seeded once per tab session so later pages keep what the app saved.
const TODAY = '2026-11-23';
const home = (page: Page) => page.getByRole('region', { name: 'Your progress' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function openOn(page: Page, last: string, passes: number, extra: object = {}) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
  const record = {
    v: 1,
    lessons: {},
    cleared: [],
    signs: {},
    streak: { current: 5, best: 5, last },
    speedrunBest: { timed: 0, relaxed: 0 },
    barya: 0,
    items: { BROWNOUT_PASS: passes, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
    ...extra,
  };
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
  await page.goto('/');
}

async function doAnActivity(page: Page) {
  await page.goto('/?module=everyday-greetings');
  await finishLesson(page, 1);
  await page.goto('/');
}

test.describe('Brownout Pass across days', () => {
  test('one missed day, one pass: the streak is kept and the pass is used by the next activity', async ({ page }) => {
    await openOn(page, '2026-11-21', 1); // 22 Nov missed
    await expect(home(page)).toContainText('Streak: 5 days · Best: 5');
    await expect(home(page)).toContainText(/Mascot: .+/); // still bored: a day was missed
    await expect(home(page)).toContainText('Brownout Passes: 1');
    await doAnActivity(page);
    await expect(home(page)).toContainText('Streak: 6 days · Best: 6');
    await expect(home(page)).not.toContainText('Brownout Passes');
    await expect(home(page)).not.toContainText('Mascot:');
  });

  test('two missed days, one pass: the streak shows 0, then restarts at 1 and the pass is kept', async ({ page }) => {
    await openOn(page, '2026-11-20', 1); // 21 and 22 Nov missed
    await expect(home(page)).toContainText('Streak: 0 days · Best: 5');
    await expect(home(page)).toContainText(/Mascot: .+/);
    await expect(home(page)).toContainText('Brownout Passes: 1');
    await doAnActivity(page);
    await expect(home(page)).toContainText('Streak: 1 day · Best: 5');
    await expect(home(page)).toContainText('Brownout Passes: 1');
    await expect(home(page)).not.toContainText('Mascot:');
  });

  test('a pass bought after the missed days never rescues the streak', async ({ page }) => {
    await openOn(page, '2026-11-20', 0, { barya: 100, cleared: ['alphabet-a-m'] });
    await expect(home(page)).toContainText('Streak: 0 days · Best: 5');
    await expect(home(page)).not.toContainText('Brownout Passes');
    await button(page, 'Open Sari-Sari Store').click();
    await button(page, 'Brownout Pass').click(); // its card in the store picture
    await button(page, 'Buy Brownout Pass for 50 Barya').click();
    await expect(page.getByRole('status')).toHaveText('Bought Brownout Pass. Barya left: 50');
    await page.keyboard.press('Escape'); // closes the card
    await page.keyboard.press('Escape');
    await expect(home(page)).toContainText('Streak: 0 days · Best: 5'); // buying did not bring the streak back
    await expect(home(page)).toContainText('Brownout Passes: 1');
    await doAnActivity(page);
    await expect(home(page)).toContainText('Streak: 1 day · Best: 5');
    await expect(home(page)).toContainText('Brownout Passes: 1'); // kept for a later missed day
  });
});
