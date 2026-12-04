import { expect, test, type Page } from './support/fixtures';
import {
  answer,
  askedSign,
  askedWord,
  cardPick,
  choicesOf,
  cont,
  finishLesson,
  kindOf,
  leftOf,
  leftSign,
  LESSON_DONE,
  photoOfLetter,
  playLesson,
  prompt,
  rightOf,
  scenario,
  scenarios,
  skipIntros,
  solve,
  start,
  status,
  tileFor,
  tilesOf,
  type Kind,
} from './support/lessonSteps';

const retryLabel = (page: Page) => page.getByText('Retry a mistake', { exact: true });
const bonus = (page: Page) => page.getByRole('button', { name: 'Start Bonus round', exact: true });
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true });

test.describe('lesson path', () => {
  test("guide, don't lock (Dec 4): a finished lesson offers its next stage first, moving on beside it; the path stays on it", async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await playLesson(page, 1);
    const next = page.getByRole('button', { name: 'Next: Lesson 1 · Practice', exact: true });
    await expect(next).toBeVisible();
    await expect(page.getByRole('button', { name: 'Skip to Lesson 2', exact: true })).toBeVisible();
    await next.click();
    await expect(page.getByText(/^Step 1 of \d+$/)).toBeVisible(); // the same lesson again, at its Practice stage
    await page.keyboard.press('Escape');
    // Back on the path: Lesson 1 is still the current stop (at Practice), and Lesson 2 is open.
    await expect(page.locator('.path-stop.is-current')).toContainText('Lesson 1');
    await expect(start(page, 2)).toBeEnabled();
    await start(page, 2).click();
    await expect(page.getByText(/^Step 1 of \d+$/)).toBeVisible();
  });

  test('FSL Alphabet A–M is three short lessons with only Lesson 1 open', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await expect(page.getByRole('heading', { level: 3, name: 'Lessons' })).toBeVisible();
    // The path: Lesson 1's card is open; the locked lessons give their size in their node's description.
    await expect(page.getByText('Lesson 1 · 5 signs', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 4, name: 'Lesson 2' })).toBeVisible();
    await expect(start(page, 2)).toHaveAccessibleDescription(/^4 signs · Letters F, G, H, I · Locked$/);
    await expect(start(page, 3)).toHaveAccessibleDescription(/^4 signs · Letters J, K, L, M · Locked$/);
    await expect(start(page, 1)).toBeEnabled();
    await expect(start(page, 2)).toBeDisabled();
    await expect(start(page, 3)).toBeDisabled();
    await expect(page.getByText('Locked — finish Lesson 1 first', { exact: true })).toBeVisible();
  });

  test('Lesson 1 introduces five letters, mixes eleven exercises, ends with two sign it steps, then opens Lesson 2', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Lesson 1 — FSL Alphabet: A–M' })).toBeFocused();
    for (const [i, letter] of ['A', 'B', 'C', 'D', 'E'].entries()) {
      await expect(page.getByText(`Step ${i + 1} of 18`, { exact: true })).toBeVisible();
      await expect(page.getByRole('article', { name: letter })).toBeVisible();
      await cont(page).click();
    }
    // The first exercise is always "what does this sign mean?": answer it wrong.
    await expect(prompt(page)).toBeFocused();
    await expect(prompt(page)).toHaveText('What does this sign mean?');
    await expect(choicesOf(page)).toHaveCount(4);
    await expect(cont(page)).toHaveCount(0); // answer first
    const correct = await answer(page, false);
    await expect(status(page)).toHaveText(`Not quite — the answer is ${correct}`);
    await expect(cont(page)).toBeFocused();
    await expect(choicesOf(page).first()).toBeDisabled(); // one answer per exercise
    await cont(page).click();

    // The mistake made the lesson one step longer: it is asked again at the very end.
    const kinds: Kind[] = ['MEANING'];
    for (let step = 7; step <= 19; step++) {
      await expect(page.getByText(`Step ${step} of 19`, { exact: true })).toBeVisible();
      await expect(prompt(page)).toBeFocused();
      await expect(retryLabel(page)).toHaveCount(step === 19 ? 1 : 0);
      kinds.push(await solve(page));
    }
    expect(kinds.filter((k) => k === 'MEANING')).toHaveLength(6);
    expect(kinds.filter((k) => k === 'PICTURE')).toHaveLength(5);
    expect(kinds.filter((k) => k === 'MATCH')).toHaveLength(1);
    expect(kinds.slice(-3)).toEqual(['SIGN', 'SIGN', 'MEANING']); // signing from memory, then the retry
    await expect(status(page)).toHaveText(
      LESSON_DONE(1, 12, 13, '; 2 by card pick instead of the camera; 1 mistake fixed by retrying'),
    );
    await expect(cont(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Back to lessons', exact: true }).click();
    await expect(start(page, 1)).toBeFocused();
    await expect(page.getByText('Practice next', { exact: true })).toBeVisible(); // its next stage (spec 010)
    await expect(start(page, 2)).toBeEnabled();
    await expect(start(page, 3)).toBeDisabled();

    await page.reload(); // saved on this device (handson.progress)
    await expect(start(page, 2)).toBeEnabled();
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
    await expect(status(page)).toHaveText(/^(Correct|Not quite — the answer is Letter [A-E])$/);
    await expect(cont(page)).toBeFocused();
    await page.keyboard.press('Enter');
    while ((await kindOf(page)) !== 'PICTURE') await solve(page);
    for (const img of await choicesOf(page).locator('img').all()) {
      await expect(img).toHaveAttribute('alt', /^Picture [1-4]$/); // neutral: it must not say which letter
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
    for (const img of await leftOf(page).locator('img').all()) await expect(img).toHaveAttribute('alt', /^Sign picture [1-4]$/);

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

  test('a three-sign lesson asks the three signer videos, matches Filipino words to English, and asks three scenarios', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await skipIntros(page, 3);
    // Hello and Good morning have FSL-105 videos and Goodbye a team video: each is asked by meaning.
    const kinds: Kind[] = [];
    for (let step = 4; step <= 10; step++) {
      await expect(page.getByText(`Step ${step} of 10`, { exact: true })).toBeVisible();
      const kind = await kindOf(page);
      if (kind === 'MEANING') {
        await expect(page.locator('.exercise-media video')).toHaveCount(1);
        await expect(choicesOf(page)).toHaveCount(3);
      } else if (kind === 'MATCH') {
        await expect(prompt(page)).toHaveText('Match each Filipino word to its English meaning');
        await expect(leftOf(page)).toHaveCount(3);
        await expect(leftOf(page).getByText('Paalam', { exact: true })).toHaveAttribute('lang', 'fil');
      } else {
        await expect(choicesOf(page)).toHaveCount(4);
      }
      kinds.push(await solve(page));
    }
    expect([...kinds].sort()).toEqual(['MATCH', 'MEANING', 'MEANING', 'MEANING', 'SITUATION', 'SITUATION', 'SITUATION']);
    await expect(status(page)).toHaveText(LESSON_DONE(1, 7, 7));
  });

  test('"No camera?" turns sign it into a scored picture card pick', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await skipIntros(page, 5);
    while ((await kindOf(page)) !== 'SIGN') await solve(page);
    await expect(prompt(page)).toHaveText(/^Sign “Letter [A-E]”$/);
    await expect(page.getByRole('button', { name: 'Enable camera', exact: true })).toBeVisible();
    // The privacy notice opens with the camera (a dialog on Enable camera), never inline on the step.
    await expect(page.getByRole('heading', { name: 'Minor & Guardian Privacy Notice' })).toHaveCount(0);
    await cardPick(page).click();
    await expect(prompt(page)).toHaveText(/^Which picture shows “Letter [A-E]”\?$/);
    await expect(prompt(page)).toBeFocused();
    await expect(choicesOf(page)).toHaveCount(4);
    const correct = await answer(page, false);
    await expect(status(page)).toHaveText(`Not quite — the answer is ${correct}`);
  });

  test('a mistake comes back at the end until it is answered right, and only then does the lesson finish', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await skipIntros(page, 3);
    const missed = await answer(page, false); // the first exercise is a choice (a scenario)
    await cont(page).click();
    for (let i = 0; i < 6; i++) await solve(page);
    await expect(retryLabel(page)).toBeVisible();
    await expect(page.getByText('Step 11 of 11', { exact: true })).toBeVisible();
    expect(await answer(page, false)).toBe(missed); // wrong again
    await cont(page).click();
    await expect(page.getByText('Step 12 of 12', { exact: true })).toBeVisible();
    await expect(retryLabel(page)).toBeVisible();
    await solve(page);
    await expect(status(page)).toHaveText(LESSON_DONE(1, 6, 7, '; 1 mistake fixed by retrying'));
  });

  test('Back shows the step before, as it was answered, without changing the lesson', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await expect(back(page)).toHaveCount(0); // nothing before the first step
    await cont(page).click();
    await back(page).click();
    await expect(page.getByText('Step 1 of 10', { exact: true })).toBeVisible();
    await expect(cont(page)).toBeFocused(); // Back is gone on the first step
    await skipIntros(page, 3);

    const correct = await answer(page, false);
    await cont(page).click();
    await expect(page.getByText('Step 5 of 11', { exact: true })).toBeVisible();
    await back(page).click();
    await expect(back(page)).toBeFocused();
    await expect(page.getByText('Step 4 of 11', { exact: true })).toBeVisible();
    await expect(status(page)).toHaveText(`Not quite — the answer is ${correct}`);
    await expect(choicesOf(page).first()).toBeDisabled(); // answered steps stay answered
    await cont(page).click();
    await expect(page.getByText('Step 5 of 11', { exact: true })).toBeVisible(); // no extra retry
  });
});


test.describe('scenarios and the bonus spelling round', () => {
  test('a greeting lesson asks a daily-life scenario with four choices from greetings and phrases', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await skipIntros(page, 3);
    while ((await kindOf(page)) !== 'SITUATION') await solve(page);
    await expect(prompt(page)).toBeFocused();
    await expect(scenario(page)).toHaveAttribute('lang', 'fil');
    await expect(page.getByText('Draft scenario — the team will edit it', { exact: true })).toHaveCount(0);
    await expect(choicesOf(page)).toHaveCount(4); // greetings alone has only three signs
    const sign = await askedSign(page);
    await answer(page, true);
    await expect(status(page)).toHaveText('Correct');
    expect(['Hello', 'Good morning', 'Goodbye']).toContain(sign.englishMeaning);
  });

  test('the A–M bonus round opens after Lesson 3 and fingerspells slang with picture tiles', async ({ page }) => {
    test.setTimeout(180_000); // three full lessons first
    await page.goto('/?module=alphabet-a-m');
    await expect(page.getByRole('heading', { level: 4, name: 'Bonus' })).toBeVisible();
    await expect(bonus(page)).toHaveAccessibleDescription(/^5 slang words to spell · /);
    await expect(bonus(page)).toBeDisabled();
    await expect(page.getByText('Locked — finish Lesson 3 first', { exact: true })).toBeVisible();
    for (const n of [1, 2, 3]) await finishLesson(page, n);
    await expect(bonus(page)).toBeEnabled();

    await bonus(page).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Bonus round — FSL Alphabet: A–M' })).toBeVisible();
    await expect(prompt(page)).toBeFocused(); // no introductions: straight to the first word
    await expect(page.getByText('Fingerspell modern Filipino slang that usually has no sign of its own.', { exact: true })).toBeVisible();
    await expect(page.getByText('Step 1 of 5', { exact: true })).toBeVisible();
    const word = await askedWord(page);
    expect(['KILIG', 'GIGIL', 'DEDMA', 'EME', 'ALAEH']).toContain(word);
    for (const img of await tilesOf(page).locator('img').all()) await expect(img).toHaveAttribute('alt', /^Picture \d+$/);

    // A wrong tile first, then the word letter by letter (by keyboard).
    await tilesOf(page).filter({ hasNot: page.locator(`img[src="${photoOfLetter(word[0])}"]`) }).first().click();
    await expect(status(page)).toHaveText('Not the next letter — try again');
    for (const [i, letter] of [...word].entries()) {
      await tileFor(page, letter).focus();
      await page.keyboard.press('Enter');
      if (i < word.length - 1) await expect(status(page)).toHaveText(`Spelled: ${word.slice(0, i + 1)}`);
    }
    await expect(status(page)).toHaveText(`${word} spelled — 1 wrong tile`);
    await expect(cont(page)).toBeFocused();
    await cont(page).click();
    for (let i = 0; i < 5; i++) await solve(page); // four words, then the missed one again
    await expect(status(page)).toHaveText(`Bonus round complete — 4 of 5 correct; 1 mistake fixed by retrying`);
  });

  test('modules without a word list have no bonus round', async ({ page }) => {
    await page.goto('/?module=common-phrases');
    await expect(bonus(page)).toHaveCount(0);
  });
});

test.describe('mascot lines and Classroom Mode', () => {
  const classroom = (page: Page) => page.getByRole('button', { name: 'Classroom Mode', exact: true });
  const mascot = (page: Page) => page.locator('.step-actions .mascot-line');

  test('number keys 1-4 pick an answer while the lesson has focus', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await skipIntros(page, 5);
    while ((await kindOf(page)) !== 'MEANING') await solve(page); // to the first "What does this sign mean?"
    await expect(prompt(page)).toBeFocused(); // focus is inside the lesson
    const sign = await askedSign(page);
    const right = (await choicesOf(page).allTextContents()).indexOf(sign.englishMeaning);
    expect(right).toBeGreaterThanOrEqual(0);
    await page.keyboard.press(String(right + 1));
    await expect(status(page)).toHaveText('Correct');
  });

  test('the mascot reacts to answers in Pinoy tone, beside the written feedback', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await expect(classroom(page)).toHaveAttribute('aria-pressed', 'false');
    await start(page, 1).click();
    await skipIntros(page, 5);
    await expect(mascot(page)).toBeEmpty(); // nothing to react to yet
    const correct = await answer(page, false);
    await expect(status(page)).toHaveText(`Not quite — the answer is ${correct}`); // the written feedback stays
    await expect(mascot(page)).toHaveText('Mascot: Sablay! Bawi ka next.');
    await cont(page).click();
    await answer(page, true);
    await expect(mascot(page)).toHaveText("Mascot: Uy, galing! Tama 'yan.");
  });

  test('Classroom Mode switches the tone at once, scenarios included, and is remembered after reload', async ({ page }) => {
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await skipIntros(page, 3);
    while ((await kindOf(page)) !== 'SITUATION') await solve(page);
    const sign = await askedSign(page);
    const prompts = scenarios.find((p) => p.signId === sign.id)!;
    await expect(scenario(page)).toHaveText(prompts.pinoy);
    await expect(scenario(page)).toHaveAttribute('lang', 'fil');

    await classroom(page).click();
    await expect(classroom(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(scenario(page)).toHaveText(prompts.classroom);
    await expect(scenario(page)).toHaveAttribute('lang', 'en');
    await answer(page, true);
    await expect(mascot(page)).toHaveText('Mascot: Correct.');
    await cont(page).click();
    while (!/ complete — /.test((await status(page).textContent()) ?? '')) await solve(page);
    await expect(mascot(page)).toHaveText('Mascot: Complete. Well done.');

    await page.reload();
    await expect(classroom(page)).toHaveAttribute('aria-pressed', 'true');
    // One setting plus the saved progress record (no PII; checked field by field in progress.spec.ts) and the welcome answers.
    expect(await page.evaluate(() => Object.keys(window.localStorage).sort())).toEqual(['handson.progress', 'handson.tone', 'handson.welcome']); // handson.welcome: the test setup's skipped welcome
    await classroom(page).click();
    await expect(classroom(page)).toHaveAttribute('aria-pressed', 'false');
  });
});
