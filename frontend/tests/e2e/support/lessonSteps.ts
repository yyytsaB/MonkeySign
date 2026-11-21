// Shared lesson E2E helpers: read the screen the way a learner does and answer each step.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

export interface Sign {
  englishMeaning: string;
  filipinoMeaning: string;
  referenceMedia: { type: string; src: string }[];
}
export const signs: Sign[] = JSON.parse(readFileSync(new URL('../../../src/content/fsl.json', import.meta.url), 'utf8')).modules.flatMap(
  (m: { signs: Sign[] }) => m.signs,
);
export const pictureOf = (sign: Sign) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;

export const start = (page: Page, n: number) => page.getByRole('button', { name: `Start Lesson ${n}`, exact: true });
export const cont = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
export const prompt = (page: Page) => page.locator('#exercise-prompt');
export const status = (page: Page) => page.getByRole('status');
export const choicesOf = (page: Page) => page.getByRole('group', { name: /^(What does this sign mean\?|Which picture shows)/ }).getByRole('button');
export const leftOf = (page: Page) => page.getByRole('group', { name: /^(Signs|Filipino words)$/ }).getByRole('button');
export const rightOf = (page: Page) => page.getByRole('group', { name: 'English meanings' }).getByRole('button');
export const LABEL = 'prototype references, pending FSL educator review';
export const LESSON_DONE = (n: number, correct: number, total: number, notes = '') =>
  `Lesson ${n} complete — ${correct} of ${total} correct${notes} (${LABEL})`;

export type Kind = 'MEANING' | 'PICTURE' | 'MATCH' | 'SIGN';
export async function kindOf(page: Page): Promise<Kind> {
  const text = (await prompt(page).textContent()) ?? '';
  if (text.startsWith('Sign ')) return 'SIGN';
  return text.startsWith('Match') ? 'MATCH' : text.startsWith('Which picture') ? 'PICTURE' : 'MEANING';
}

/** The sign a choice exercise asks about, read from what the learner sees. */
export async function askedSign(page: Page): Promise<Sign> {
  const meaning = /“(.+)”/.exec((await prompt(page).textContent()) ?? '')?.[1];
  if (meaning) return signs.find((s) => s.englishMeaning === meaning)!; // picture choice
  const src = await page.locator('.exercise-media img, .exercise-media video').getAttribute('src');
  return signs.find((s) => s.referenceMedia[0].src === src)!; // meaning choice
}

/** Answers the current choice exercise right or wrong and returns the correct answer's text. */
export async function answer(page: Page, right: boolean): Promise<string> {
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
export async function leftSign(page: Page, i: number): Promise<Sign> {
  const button = leftOf(page).nth(i);
  const src = (await button.locator('img').count()) > 0 ? await button.locator('img').getAttribute('src') : null;
  const text = (await button.textContent()) ?? '';
  return signs.find((s) => (src ? pictureOf(s) === src : s.filipinoMeaning === text))!;
}

/** Matches every pair correctly, by keyboard: choose a left button, then its English meaning. */
export async function matchAll(page: Page) {
  const count = await leftOf(page).count();
  for (let i = 0; i < count; i++) {
    const sign = await leftSign(page, i);
    await leftOf(page).nth(i).click();
    await rightOf(page).getByText(sign.englishMeaning, { exact: true }).click();
  }
}

export const cardPick = (page: Page) => page.getByRole('button', { name: 'No camera? Pick the picture instead', exact: true });

/** Solves the current exercise (right, or wrong) and continues; "sign it" by its card pick. Returns its kind. */
export async function solve(page: Page, right = true): Promise<Kind> {
  const kind = await kindOf(page);
  if (kind === 'MATCH') await matchAll(page);
  else {
    if (kind === 'SIGN') await cardPick(page).click();
    await answer(page, right);
  }
  await cont(page).click();
  return kind;
}

export async function skipIntros(page: Page, count: number) {
  for (let i = 0; i < count; i++) await cont(page).click();
}
