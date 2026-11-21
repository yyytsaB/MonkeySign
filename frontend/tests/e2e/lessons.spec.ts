import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

interface Sign {
  englishMeaning: string;
  referenceMedia: { type: string; src: string }[];
}
const signs: Sign[] = JSON.parse(readFileSync(new URL('../../src/content/fsl.json', import.meta.url), 'utf8')).modules.flatMap(
  (m: { signs: Sign[] }) => m.signs,
);

const start = (page: Page, n: number) => page.getByRole('button', { name: `Start Lesson ${n}`, exact: true });
const cont = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
const prompt = (page: Page) => page.locator('#exercise-prompt');
const choicesOf = (page: Page) => page.getByRole('group', { name: /^(What does this sign mean\?|Which picture shows)/ }).getByRole('button');
const LABEL = 'prototype references, pending FSL educator review';
const LESSON_DONE = (n: number, correct: number, total: number) => `Lesson ${n} complete — ${correct} of ${total} correct (${LABEL})`;

/** The sign the current exercise asks about, read from what the learner sees. */
async function askedSign(page: Page): Promise<Sign> {
  const text = (await prompt(page).textContent()) ?? '';
  const meaning = /“(.+)”/.exec(text)?.[1];
  if (meaning) return signs.find((s) => s.englishMeaning === meaning)!; // PICK_SIGN
  const src = await page.locator('.exercise-media img, .exercise-media video').getAttribute('src');
  return signs.find((s) => s.referenceMedia[0].src === src)!; // PICK_MEANING
}

/** Answers the current exercise right or wrong and returns the correct answer's text. */
async function answer(page: Page, right: boolean): Promise<string> {
  const sign = await askedSign(page);
  const picture = sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;
  const isAsked = async (i: number) => {
    const option = choicesOf(page).nth(i);
    return picture && (await option.locator('img').count()) > 0
      ? (await option.locator('img').getAttribute('src')) === picture
      : (await option.textContent()) === sign.englishMeaning;
  };
  const count = await choicesOf(page).count();
  for (let i = 0; i < count; i++) {
    if ((await isAsked(i)) === right) {
      await choicesOf(page).nth(i).click();
      break;
    }
  }
  return sign.englishMeaning;
}

async function skipIntros(page: Page, count: number) {
  for (let i = 0; i < count; i++) await cont(page).click();
}

test.describe('lesson path (session-only unlocks)', () => {
  test('FSL Alphabet A–M is three short lessons with only Lesson 1 open', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await expect(page.getByRole('heading', { level: 3, name: 'Lessons' })).toBeVisible();
    await expect(page.getByText('Lesson 1 · 5 signs', { exact: true })).toBeVisible();
    await expect(page.getByText('Lesson 2 · 4 signs', { exact: true })).toBeVisible();
    await expect(page.getByText('Lesson 3 · 4 signs', { exact: true })).toBeVisible();
    await expect(start(page, 1)).toBeEnabled();
    await expect(start(page, 2)).toBeDisabled();
    await expect(start(page, 3)).toBeDisabled();
    await expect(page.getByText('Locked — finish Lesson 1 first', { exact: true })).toBeVisible();
  });

  test('Lesson 1 introduces five letters, asks each by meaning and by picture, scores it, then opens Lesson 2', async ({
    page,
  }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — FSL Alphabet: A–M' })).toBeFocused();
    for (const [i, letter] of ['A', 'B', 'C', 'D', 'E'].entries()) {
      await expect(page.getByText(`Step ${i + 1} of 15`, { exact: true })).toBeVisible();
      await expect(page.getByRole('article', { name: letter })).toBeVisible();
      await cont(page).click();
    }
    // Ten exercises: five "what does this sign mean?", then five "which picture shows ...?".
    for (let i = 0; i < 10; i++) {
      await expect(page.getByText(`Step ${i + 6} of 15`, { exact: true })).toBeVisible();
      await expect(prompt(page)).toBeFocused();
      await expect(prompt(page)).toHaveText(i < 5 ? 'What does this sign mean?' : /^Which picture shows “Letter [A-E]”\?$/);
      await expect(choicesOf(page)).toHaveCount(4);
      await expect(cont(page)).toHaveCount(0); // answer first
      const correct = await answer(page, i !== 0);
      await expect(page.getByRole('status')).toHaveText(i === 0 ? `Incorrect — the answer is ${correct}` : 'Correct');
      await expect(cont(page)).toBeFocused();
      await expect(choicesOf(page).first()).toBeDisabled(); // one answer per exercise
      await cont(page).click();
    }
    await expect(page.getByRole('status')).toHaveText(LESSON_DONE(1, 9, 10));
    await expect(cont(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Back to lessons', exact: true }).click();
    await expect(start(page, 1)).toBeFocused();
    await expect(page.getByText('Done', { exact: true })).toBeVisible();
    await expect(start(page, 2)).toBeEnabled();
    await expect(start(page, 3)).toBeDisabled();

    await page.reload(); // unlocks are not saved until M4
    await expect(start(page, 2)).toBeDisabled();
  });

  test('Escape leaves a lesson and returns focus to its Start button', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await cont(page).click();
    await page.keyboard.press('Escape');
    await expect(start(page, 1)).toBeFocused();
    await expect(start(page, 2)).toBeDisabled(); // an unfinished lesson unlocks nothing
  });

  test('Everyday Greetings is one lesson of three signs', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await expect(page.getByText('Lesson 1 · 3 signs', { exact: true })).toBeVisible();
    await expect(start(page, 2)).toHaveCount(0);
  });

  test('pictures carry text alternatives, and an exercise can be answered by keyboard alone', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await skipIntros(page, 5);
    for (let i = 0; i < 5; i++) {
      await answer(page, true);
      await cont(page).click();
    }
    await expect(prompt(page)).toHaveText(/^Which picture shows/);
    for (const img of await choicesOf(page).locator('img').all()) {
      await expect(img).toHaveAttribute('alt', /^Unreviewed reference photo of Letter [A-E] /);
    }
    await expect(prompt(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(choicesOf(page).first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText(/^(Correct|Incorrect — the answer is Letter [A-E])$/);
    await expect(cont(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Step 12 of 15', { exact: true })).toBeVisible();
  });

  test('a three-sign lesson offers three meanings for each video with its own signer', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await skipIntros(page, 3);
    // Hello and Good morning have FSL-105 videos; Goodbye still shares the synthetic placeholder, so it is not asked.
    for (let i = 0; i < 2; i++) {
      await expect(page.getByText(`Step ${i + 4} of 5`, { exact: true })).toBeVisible();
      await expect(page.locator('.exercise-media video')).toHaveCount(1);
      await expect(choicesOf(page)).toHaveCount(3);
      await answer(page, true);
      await cont(page).click();
    }
    await expect(page.getByRole('status')).toHaveText(LESSON_DONE(1, 2, 2));
  });
});
