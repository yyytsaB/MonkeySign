import { answerCameraOfferMyself, cameraOffer, expect, test, type Page } from './support/fixtures';
import { answer, cardPick, cont, kindOf, LABEL, prompt, solve, start, status, type Kind } from './support/lessonSteps';

// Lesson stages (spec 010): a learned lesson goes on to Practice (no intro cards, every sign signed from memory).
// Seeded record + fake clock; the streak is seeded as already active today so the +5 new-day bonus stays out of the sums.
const TODAY = '2026-12-02';

async function openWithLessons(page: Page, lessons: Record<string, number[]>, stages: object = {}, { fakeTimers = false } = {}) {
  // Fake timers (Master's clock) also fix the date; otherwise only the date is fixed.
  if (fakeTimers) await page.clock.install({ time: new Date(`${TODAY}T09:00:00`) });
  else await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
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
const PRACTISED = { 'alphabet-a-m': { 1: 2 } };
const startMaster = (page: Page) => page.getByRole('button', { name: 'Start Master', exact: true }).click();
const relaxed = (page: Page) => page.getByLabel('Relaxed timing (no timer)');
const hud = (page: Page, text: string | RegExp) => page.locator('.lesson-stage p.visually-hidden').filter({ hasText: text });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('lesson stages', () => {
  test('a learned lesson starts Practice: each letter recalled, every letter signed from memory, a match to close; +5 Barya', async ({ page }) => {
    await openWithLessons(page, { 'alphabet-a-m': [1] });
    await button(page, 'Start Lesson 1 · Practice').click();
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

  test('a practised lesson opens Master: its rules, then every letter picked among look-alikes and signed, no Show me; +10 Barya', async ({ page }) => {
    await openWithLessons(page, { 'alphabet-a-m': [1] }, PRACTISED);
    await button(page, 'Start Lesson 1 · Master').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 · Master — FSL Alphabet: A–M' })).toBeFocused();
    await expect(page.getByText('3 hearts', { exact: true })).toBeVisible();
    await relaxed(page).check();
    await startMaster(page);
    await expect(page.getByText('Step 1 of 10', { exact: true })).toBeVisible();
    await expect(prompt(page)).toBeFocused();
    await expect(hud(page, 'Hearts: 3 of 3')).toHaveText('Hearts: 3 of 3'); // Relaxed: no clock
    const kinds: Kind[] = [];
    while (!/ complete — /.test((await status(page).textContent()) ?? '')) {
      if ((await kindOf(page)) === 'SIGN') await expect(page.getByRole('button', { name: 'Show me', exact: true })).toHaveCount(0);
      kinds.push(await solve(page));
    }
    expect(kinds).toEqual([...Array(5).fill('PICTURE'), ...Array(5).fill('SIGN')]);
    await expect(status(page)).toHaveText(
      `Lesson 1 · Master complete — 10 of 10 correct; 3 of 3 hearts left; 5 by card pick instead of the camera (${LABEL})`,
    );
    await expect(page.getByText('Lesson mastered!', { exact: true })).toBeVisible();
    expect(await saved(page)).toMatchObject({ stages: { 'alphabet-a-m': { 1: 3 } }, barya: 10 });
  });

  test('three mistakes run out of hearts: Master ends, nothing is lost, and Try again starts over', async ({ page }) => {
    await openWithLessons(page, { 'alphabet-a-m': [1] }, PRACTISED);
    await start(page, 1).click();
    await relaxed(page).check();
    await startMaster(page);
    for (let miss = 0; miss < 3; miss++) {
      await answer(page, false);
      await expect(status(page)).toHaveText(/^Not quite — the answer is /);
      await cont(page).click();
    }
    await expect(status(page)).toHaveText(`Out of hearts — Lesson 1 · Master ended with 0 right. Nothing is lost: try again any time (${LABEL})`);
    await expect(page.locator('.lesson-done-title')).toHaveText('Out of hearts');
    expect(await saved(page)).toMatchObject({ stages: { 'alphabet-a-m': { 1: 2 } }, barya: 0 });
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(page.getByText('Step 1 of 10', { exact: true })).toBeVisible();
    await expect(prompt(page)).toBeFocused();
    await expect(hud(page, 'Hearts: 3 of 3')).toBeAttached();
  });

  test("Master's clock: 10 s to pick and a time-out costs a heart; a sign step's clock waits until the camera sees a hand", async ({ page }) => {
    await openWithLessons(page, { 'alphabet-a-m': [1] }, PRACTISED, { fakeTimers: true });
    await answerCameraOfferMyself(page);
    await start(page, 1).click();
    await startMaster(page);
    await cameraOffer(page).getByRole('button', { name: 'Decide later', exact: true }).click();
    await expect(hud(page, 'Hearts: 3 of 3 · Time left: 10 s')).toHaveText('Hearts: 3 of 3 · Time left: 10 s');
    await page.clock.fastForward(11_000);
    await expect(status(page)).toHaveText(/^Time's up — the answer is /);
    await expect(hud(page, 'Hearts: 2 of 3')).toHaveText('Hearts: 2 of 3');
    await cont(page).click();
    while ((await kindOf(page)) !== 'SIGN') await solve(page);
    await page.clock.fastForward(30_000); // no camera running: the clock waits
    await expect(hud(page, 'Time left')).toHaveText('Hearts: 2 of 3 · Time left: 15 s — paused until the camera sees your hand');
    await cardPick(page).click();
    await expect(hud(page, 'Time left')).toHaveText('Hearts: 2 of 3 · Time left: 10 s'); // a picture pick is a pick
  });

  test("the paths show each lesson's stage: a ring filling a third per stage, the next stage in words, gold with a crown once mastered", async ({ page }) => {
    await openWithLessons(page, { 'alphabet-a-m': [1, 2, 3] }, { 'alphabet-a-m': { 2: 2, 3: 3 } });
    // The module page: a done lesson's button starts its next stage.
    await expect(button(page, 'Start Lesson 1 · Practice')).toHaveAccessibleDescription(/ · Practice next$/);
    await expect(button(page, 'Start Lesson 2 · Master')).toHaveAccessibleDescription(/ · Master next$/);
    await expect(button(page, 'Play Lesson 3 · Master again')).toHaveAccessibleDescription(/ · Mastered$/);
    const stop = (n: number) => page.locator('.path-stop').filter({ has: page.getByRole('heading', { level: 4, name: `Lesson ${n}`, exact: true }) });
    for (const n of [1, 2, 3]) await expect(stop(n).locator('.stage-ring path.is-filled')).toHaveCount(n);
    await expect(page.locator('.path-stop .stage-ring')).toHaveCount(3); // done lessons only: no ring on the bonus round
    await expect(page.locator('.path-stop.is-mastered')).toHaveCount(1);
    await expect(stop(3)).toContainText('4 signs · Mastered');
    // The home path says the same, in its tooltips and captions.
    await page.goto('/');
    const node = (n: number) => button(page, `Lesson ${n} of FSL Alphabet: A–M`);
    await expect(node(1)).toHaveAccessibleDescription(/ Learned · Start Practice$/);
    await expect(node(2)).toHaveAccessibleDescription(/ Practised · Start Master$/);
    await expect(node(3)).toHaveAccessibleDescription(/ Mastered · Play Master again$/);
    await expect(page.getByText('Lesson 1 · Practice next', { exact: true })).toBeVisible();
    await expect(page.getByText('Lesson 3 · Mastered', { exact: true })).toBeVisible();
    await expect(page.locator('.path-node.is-mastered .stage-ring path.is-filled')).toHaveCount(3);
    await node(3).click(); // a mastered lesson plays Master again
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 3 · Master — FSL Alphabet: A–M' })).toBeFocused();
  });

  test('a new lesson is still the Learn lesson, intro cards first', async ({ page }) => {
    await openWithLessons(page, { 'alphabet-a-m': [1] });
    await start(page, 2).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 2 — FSL Alphabet: A–M' })).toBeFocused();
    await expect(page.getByRole('article', { name: 'F' })).toBeVisible();
  });
});
