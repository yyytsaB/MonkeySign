import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

interface Sign {
  englishMeaning: string;
  filipinoMeaning: string;
  referenceMedia: { type: string; src: string }[];
}
const signs: Sign[] = JSON.parse(readFileSync(new URL('../../src/content/fsl.json', import.meta.url), 'utf8')).modules.flatMap(
  (m: { signs: Sign[] }) => m.signs,
);
const pictureOf = (sign: Sign) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;

const start = (page: Page, n: number) => page.getByRole('button', { name: `Start Lesson ${n}`, exact: true });
const cont = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
const prompt = (page: Page) => page.locator('#exercise-prompt');
const status = (page: Page) => page.getByRole('status');
const choicesOf = (page: Page) => page.getByRole('group', { name: /^(What does this sign mean\?|Which picture shows)/ }).getByRole('button');
const leftOf = (page: Page) => page.getByRole('group', { name: /^(Signs|Filipino words)$/ }).getByRole('button');
const rightOf = (page: Page) => page.getByRole('group', { name: 'English meanings' }).getByRole('button');
const LABEL = 'prototype references, pending FSL educator review';
const LESSON_DONE = (n: number, correct: number, total: number) => `Lesson ${n} complete — ${correct} of ${total} correct (${LABEL})`;

type Kind = 'MEANING' | 'PICTURE' | 'MATCH';
async function kindOf(page: Page): Promise<Kind> {
  const text = (await prompt(page).textContent()) ?? '';
  return text.startsWith('Match') ? 'MATCH' : text.startsWith('Which picture') ? 'PICTURE' : 'MEANING';
}

/** The sign a choice exercise asks about, read from what the learner sees. */
async function askedSign(page: Page): Promise<Sign> {
  const meaning = /“(.+)”/.exec((await prompt(page).textContent()) ?? '')?.[1];
  if (meaning) return signs.find((s) => s.englishMeaning === meaning)!; // picture choice
  const src = await page.locator('.exercise-media img, .exercise-media video').getAttribute('src');
  return signs.find((s) => s.referenceMedia[0].src === src)!; // meaning choice
}

/** Answers the current choice exercise right or wrong and returns the correct answer's text. */
async function answer(page: Page, right: boolean): Promise<string> {
  const sign = await askedSign(page);
  const picture = pictureOf(sign);
  const count = await choicesOf(page).count();
  for (let i = 0; i < count; i++) {
    const option = choicesOf(page).nth(i);
    const isAsked =
      picture && (await option.locator('img').count()) > 0
        ? (await option.locator('img').getAttribute('src')) === picture
        : (await option.textContent()) === sign.englishMeaning;
    if (isAsked === right) {
      await option.click();
      break;
    }
  }
  return sign.englishMeaning;
}

/** The sign a left-column match button stands for (its picture or its Filipino word). */
async function leftSign(page: Page, i: number): Promise<Sign> {
  const button = leftOf(page).nth(i);
  const src = (await button.locator('img').count()) > 0 ? await button.locator('img').getAttribute('src') : null;
  const text = (await button.textContent()) ?? '';
  return signs.find((s) => (src ? pictureOf(s) === src : s.filipinoMeaning === text))!;
}

/** Matches every pair correctly, by keyboard: choose a left button, then its English meaning. */
async function matchAll(page: Page) {
  const count = await leftOf(page).count();
  for (let i = 0; i < count; i++) {
    const sign = await leftSign(page, i);
    await leftOf(page).nth(i).click();
    await rightOf(page).getByText(sign.englishMeaning, { exact: true }).click();
  }
}

/** Solves the current exercise (right, or the first choice wrong) and continues; returns its kind. */
async function solve(page: Page, right = true): Promise<Kind> {
  const kind = await kindOf(page);
  if (kind === 'MATCH') await matchAll(page);
  else await answer(page, right);
  await cont(page).click();
  return kind;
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

  test('Lesson 1 introduces five letters, mixes eleven exercises, scores them, then opens Lesson 2', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — FSL Alphabet: A–M' })).toBeFocused();
    for (const [i, letter] of ['A', 'B', 'C', 'D', 'E'].entries()) {
      await expect(page.getByText(`Step ${i + 1} of 16`, { exact: true })).toBeVisible();
      await expect(page.getByRole('article', { name: letter })).toBeVisible();
      await cont(page).click();
    }
    // The first exercise is always "what does this sign mean?": answer it wrong.
    await expect(prompt(page)).toBeFocused();
    await expect(prompt(page)).toHaveText('What does this sign mean?');
    await expect(choicesOf(page)).toHaveCount(4);
    await expect(cont(page)).toHaveCount(0); // answer first
    const correct = await answer(page, false);
    await expect(status(page)).toHaveText(`Incorrect — the answer is ${correct}`);
    await expect(cont(page)).toBeFocused();
    await expect(choicesOf(page).first()).toBeDisabled(); // one answer per exercise
    await cont(page).click();

    const kinds: Kind[] = ['MEANING'];
    for (let step = 7; step <= 16; step++) {
      await expect(page.getByText(`Step ${step} of 16`, { exact: true })).toBeVisible();
      await expect(prompt(page)).toBeFocused();
      kinds.push(await solve(page));
    }
    expect(kinds.filter((k) => k === 'MEANING')).toHaveLength(5);
    expect(kinds.filter((k) => k === 'PICTURE')).toHaveLength(5);
    expect(kinds.filter((k) => k === 'MATCH')).toHaveLength(1);
    await expect(status(page)).toHaveText(LESSON_DONE(1, 10, 11));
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

  test('a choice can be answered by keyboard alone, and pictures carry text alternatives', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await skipIntros(page, 5);
    await expect(prompt(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(choicesOf(page).first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText(/^(Correct|Incorrect — the answer is Letter [A-E])$/);
    await expect(cont(page)).toBeFocused();
    await page.keyboard.press('Enter');
    while ((await kindOf(page)) !== 'PICTURE') await solve(page);
    for (const img of await choicesOf(page).locator('img').all()) {
      await expect(img).toHaveAttribute('alt', /^Unreviewed reference photo of Letter [A-E] /);
    }
  });

  test('pairs are matched by keyboard; a wrong pair says so and stays retryable', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await skipIntros(page, 5);
    while ((await kindOf(page)) !== 'MATCH') await solve(page);
    await expect(prompt(page)).toHaveText('Match each sign to its meaning');
    await expect(leftOf(page)).toHaveCount(4);
    await expect(rightOf(page)).toHaveCount(4);
    for (const img of await leftOf(page).locator('img').all()) await expect(img).toHaveAttribute('alt', /Letter [A-E]/);

    // Keyboard: Tab to the first sign, choose it, Tab on to a wrong meaning.
    const first = await leftSign(page, 0);
    await page.keyboard.press('Tab');
    await expect(leftOf(page).first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(leftOf(page).first()).toHaveAttribute('aria-pressed', 'true');
    const wrong = rightOf(page).filter({ hasNotText: first.englishMeaning }).first();
    await wrong.focus();
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText('Not a pair — try again');
    await expect(leftOf(page).first()).toHaveAttribute('aria-pressed', 'false');
    await expect(leftOf(page).first()).toBeFocused();

    // Retry with the right meaning.
    await page.keyboard.press('Enter');
    await rightOf(page).getByText(first.englishMeaning, { exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(status(page)).toHaveText(`Matched: ${first.englishMeaning}`);
    await expect(leftOf(page).first()).toBeDisabled();
    await expect(leftOf(page).first()).toContainText('(matched)');

    for (let i = 1; i < 4; i++) {
      const sign = await leftSign(page, i);
      await leftOf(page).nth(i).click();
      await rightOf(page).getByText(sign.englishMeaning, { exact: true }).click();
    }
    await expect(status(page)).toHaveText('All pairs matched — 1 wrong try');
    await expect(cont(page)).toBeFocused();
  });

  test('a three-sign lesson asks the two signer videos, then matches Filipino words to English', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await skipIntros(page, 3);
    // Hello and Good morning have FSL-105 videos; Goodbye still shares the synthetic placeholder, so it is only matched.
    for (let i = 0; i < 2; i++) {
      await expect(page.getByText(`Step ${i + 4} of 6`, { exact: true })).toBeVisible();
      await expect(page.locator('.exercise-media video')).toHaveCount(1);
      await expect(choicesOf(page)).toHaveCount(3);
      await solve(page);
    }
    await expect(prompt(page)).toHaveText('Match each Filipino word to its English meaning');
    await expect(leftOf(page)).toHaveCount(3);
    await expect(leftOf(page).getByText('Paalam', { exact: true })).toHaveAttribute('lang', 'fil');
    await solve(page);
    await expect(status(page)).toHaveText(LESSON_DONE(1, 3, 3));
  });
});
