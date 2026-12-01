import { expect, test, type Page } from './support/fixtures';
import { LABEL, prompt, solve, start, status, type Kind } from './support/lessonSteps';

// Lesson stages (spec 010): a learned lesson goes on to Practice (no intro cards, every sign signed from memory).
// Seeded record + fake clock; the streak is seeded as already active today so the +5 new-day bonus stays out of the sums.
const TODAY = '2026-12-02';

async function openWithLessons(page: Page, lessons: Record<string, number[]>, stages: object = {}) {
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
  const record = {
    v: 1,
    lessons,
    stages,
    cleared: [],
    signs: {},
    streak: { current: 1, best: 1, last: TODAY },
    speedrunBest: { timed: 0, relaxed: 0 },
    barya: 0,
    items: { BROWNOUT_PASS: 0, KAPE: 0, PANDESAL: 0, PAMATO: 0 },
    daily: { day: TODAY, barya: 0, reviewed: false },
  };
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('handson.progress', JSON.stringify(r));
    }
  }, record);
  await page.goto('/?module=alphabet-a-m');
}

const saved = async (page: Page) => JSON.parse((await page.evaluate(() => localStorage.getItem('handson.progress')))!);

test.describe('lesson stages', () => {
  test('a learned lesson starts Practice: each letter recalled, every letter signed from memory, a match to close; +5 Barya', async ({ page }) => {
    await openWithLessons(page, { 'alphabet-a-m': [1] });
    await start(page, 1).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 · Practice — FSL Alphabet: A–M' })).toBeAttached();
    // No intro cards: the first screen is already an exercise.
    await expect(page.getByText('Step 1 of 11', { exact: true })).toBeVisible();
    await expect(prompt(page)).toBeFocused();
    const kinds: Kind[] = [];
    while (!/ complete — /.test((await status(page).textContent()) ?? '')) kinds.push(await solve(page));
    expect(kinds).toEqual([...Array(5).fill('PICTURE'), ...Array(5).fill('SIGN'), 'MATCH']);
    await expect(status(page)).toHaveText(`Lesson 1 · Practice complete — 11 of 11 correct; 5 by card pick instead of the camera (${LABEL})`);
    await expect(page.getByText('Practice complete!', { exact: true })).toBeVisible();
    expect(await saved(page)).toMatchObject({ lessons: { 'alphabet-a-m': [1] }, stages: { 'alphabet-a-m': { 1: 2 } }, barya: 5 });
  });

  test('a new lesson is still the Learn lesson, intro cards first', async ({ page }) => {
    await openWithLessons(page, { 'alphabet-a-m': [1] });
    await start(page, 2).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 2 — FSL Alphabet: A–M' })).toBeFocused();
    await expect(page.getByRole('article', { name: 'F' })).toBeVisible();
  });
});
