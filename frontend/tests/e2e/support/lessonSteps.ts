// Shared lesson E2E helpers: read the screen the way a learner does and answer each step.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

export interface Sign {
  id: string;
  fslGloss: string;
  englishMeaning: string;
  filipinoMeaning: string;
  referenceMedia: { type: string; src: string }[];
}
export const signs: Sign[] = JSON.parse(readFileSync(new URL('../../../src/content/fsl.json', import.meta.url), 'utf8')).modules.flatMap(
  (m: { signs: Sign[] }) => m.signs,
);
/** Lesson scenarios (Pinoy/Classroom line -> sign id), read the way the learner sees them. */
export const scenarios: { signId: string; pinoy: string; classroom: string }[] = JSON.parse(
  readFileSync(new URL('../../../src/content/prompts.json', import.meta.url), 'utf8'),
).situations;
export const pictureOf = (sign: Sign) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;

/** Lesson n's button on the module page: "Start Lesson 2", or once done its next stage ("Start Lesson 2 · Practice"). */
export const start = (page: Page, n: number) =>
  page.getByRole('button', { name: new RegExp(`^(Start Lesson ${n}( · (Practice|Master))?|Play Lesson ${n} · Master again)$`) });
export const cont = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
export const prompt = (page: Page) => page.locator('#exercise-prompt');
export const status = (page: Page) => page.getByRole('status');
export const choicesOf = (page: Page) =>
  page.getByRole('group', { name: /^(What does this sign mean\?|Which picture shows|What would you sign\?)/ }).getByRole('button');
export const tilesOf = (page: Page) => page.getByRole('group', { name: 'Letter tiles' }).getByRole('button');
export const scenario = (page: Page) => page.locator('.scenario');
export const leftOf = (page: Page) => page.getByRole('group', { name: /^(Signs|Filipino words)$/ }).getByRole('button');
export const rightOf = (page: Page) => page.getByRole('group', { name: 'English meanings' }).getByRole('button');
/** A finished lesson's status line (no prototype label since every sign was reviewed, Dec 4, 2026). */
export const LESSON_DONE = (n: number, correct: number, total: number, notes = '') => `Lesson ${n} complete — ${correct} of ${total} correct${notes}`;

export type Kind = 'MEANING' | 'PICTURE' | 'MATCH' | 'SIGN' | 'SITUATION' | 'SPELL';
export async function kindOf(page: Page): Promise<Kind> {
  const text = (await prompt(page).textContent()) ?? '';
  if (text.startsWith('Sign ')) return 'SIGN';
  if (text.startsWith('What would you sign')) return 'SITUATION';
  if (text.startsWith('Fingerspell')) return 'SPELL';
  return text.startsWith('Match') ? 'MATCH' : text.startsWith('Which picture') ? 'PICTURE' : 'MEANING';
}

/** The sign a choice exercise asks about, read from what the learner sees. */
export async function askedSign(page: Page): Promise<Sign> {
  await prompt(page).waitFor(); // the exercise has rendered, scenario line included
  if ((await scenario(page).count()) > 0) {
    const line = await scenario(page).textContent();
    return signs.find((s) => s.id === scenarios.find((p) => p.pinoy === line || p.classroom === line)?.signId)!;
  }
  const text = (await prompt(page).textContent()) ?? '';
  const meaning = /“(.+)”/.exec(text)?.[1];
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

/** The word a spelling step asks for. */
export const askedWord = async (page: Page) => /“(.+)”/.exec((await prompt(page).textContent()) ?? '')![1];
/** The reference photo of a letter, by its file: the tiles' alt text is neutral ("Picture 3") and never names the letter. */
export const photoOfLetter = (letter: string) => pictureOf(signs.find((s) => s.fslGloss === letter && pictureOf(s))!);
/** The tile showing this letter's reference photo. */
export const tileFor = (page: Page, letter: string) => tilesOf(page).filter({ has: page.locator(`img[src="${photoOfLetter(letter)}"]`) });

/** Solves the current exercise (right, or wrong) and continues; "sign it" by its card pick. Returns its kind. */
export async function solve(page: Page, right = true): Promise<Kind> {
  const kind = await kindOf(page);
  if (kind === 'MATCH') await matchAll(page);
  else if (kind === 'SPELL') for (const letter of await askedWord(page)) await tileFor(page, letter).click();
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

/** Runs lesson `n` of the open module to its summary, answering everything right (it stays on the summary). */
export async function playLesson(page: Page, n: number) {
  await start(page, n).click();
  while (!/ complete — /.test((await status(page).textContent()) ?? '')) {
    if ((await prompt(page).count()) === 0) await cont(page).click(); // an introduction
    else await solve(page);
  }
}

/** Runs lesson `n` of the open module to its summary, answering everything right, and goes back to the module page. */
export async function finishLesson(page: Page, n: number) {
  await playLesson(page, n);
  await page.getByRole('button', { name: 'Back to lessons', exact: true }).click();
}
