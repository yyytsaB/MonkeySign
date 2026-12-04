import { answerCameraOfferMyself, expect, test, type Page } from './support/fixtures';
import { answer, cardPick, kindOf, signs, skipIntros, solve, start, type Kind } from './support/lessonSteps';
import { prepare, SEED } from './support/screens';
import { seedMathRandom } from './support/seededRandom';

// In a question that asks the learner to recognise a sign, nothing a screen reader or a failed image gives them (alt text,
// titles, labels, the text of a picture option) may name the right answer. The question's own wording ("Which picture
// shows Letter A?") and the visible word choices of "What does this sign mean?" are meant to name signs and are exempt.
const GROUP = 'div[role="group"][aria-labelledby="exercise-prompt"]';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Lower case, punctuation as single spaces, padded: a whole-word match ("No" is not inside "nothing"). */
const words = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;

/** The question on screen, before it is answered: no picture, title or label names a sign. */
async function expectNoLeak(page: Page, where: string) {
  const group = page.locator(GROUP);
  await expect(group, where).toBeVisible();
  const seen = await group.evaluate((box) => {
    const names: string[] = [];
    for (const el of Array.from(box.querySelectorAll('[alt], [title], [aria-label]'))) {
      for (const attribute of ['alt', 'title', 'aria-label']) {
        const value = el.getAttribute(attribute);
        if (value) names.push(value);
      }
    }
    // A picture option is named by its picture, so the whole text of such a button counts.
    const pictureOptions = Array.from(box.querySelectorAll('button'))
      .filter((b) => b.querySelector('img, video'))
      .map((b) => b.textContent ?? '');
    return { names: [...names, ...pictureOptions], media: box.querySelectorAll('img, video').length };
  });
  expect(seen.media, `${where}: the question shows a picture or video`).toBeGreaterThan(0);
  const all = words(seen.names.join(' | '));
  for (const sign of signs) {
    expect(all.includes(words(sign.englishMeaning)), `${where}: names "${sign.englishMeaning}" in: ${seen.names.join(' | ')}`).toBe(false);
    expect(all.includes(words(sign.id)), `${where}: names the sign id "${sign.id}" in: ${seen.names.join(' | ')}`).toBe(false);
  }
}

test.describe('questions do not name their answer to a screen reader', () => {
  test.beforeEach(async ({ page }) => {
    await prepare(page);
  });

  for (const kind of ['MEANING', 'PICTURE', 'MATCH', 'SIGN'] as const satisfies readonly Kind[]) {
    test(`lesson step ${kind}`, async ({ page }) => {
      await page.goto('/?module=alphabet-a-m');
      await start(page, 3).click(); // the shared seed's new lesson (Lessons 1 and 2 go on to Practice and Master)
      await skipIntros(page, 4);
      while ((await kindOf(page)) !== kind) await solve(page);
      if (kind === 'SIGN') await cardPick(page).click(); // no camera: the card pick of a "sign it" step
      await expectNoLeak(page, `lesson ${kind}`);
    });
  }

  test('Master picture pick (look-alike choices)', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await start(page, 2).click(); // practised in the shared seed: Master is next
    await page.getByLabel('Relaxed timing (no timer)').check();
    await button(page, 'Start Master').click();
    expect(await kindOf(page)).toBe('PICTURE');
    await expectNoLeak(page, 'Master picture pick');
  });

  test('module quiz', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await button(page, 'Start Module quiz').click();
    await expectNoLeak(page, 'module quiz');
  });

  test('Daily Review', async ({ page }) => {
    await page.goto('/');
    await answerCameraOfferMyself(page);
    await button(page, 'Start Daily Review').click();
    await button(page, 'Continue without the camera').click();
    await expectNoLeak(page, 'Daily Review');
  });
});

// The bonus round and the Boss Fight of a module open only when every lesson of it is done (the shared seed has two of three).
// Seed 1 starts the alphabet Boss Fight with a letter-tile spelling prompt, whose tiles are meant to name their letters; seed 2 starts it with a card pick.
const SEED_CARD_PICK = 2;
test.describe('questions that need every lesson of the module done', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-23T09:00:00') });
    await seedMathRandom(page, SEED_CARD_PICK);
    await page.addInitScript((record) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('handson.progress', JSON.stringify(record));
      }
    }, { ...SEED, lessons: { ...SEED.lessons, 'alphabet-a-m': [1, 2, 3] } });
    await page.goto('/?module=alphabet-a-m');
  });

  test('bonus round spelling tiles', async ({ page }) => {
    await button(page, 'Start Bonus round').click();
    await expectNoLeak(page, 'bonus round tiles');
  });

  test('Boss Fight card pick', async ({ page }) => {
    await button(page, 'Start Boss Fight').click();
    await button(page, 'Start Boss Fight').click();
    const pick = button(page, 'No camera? Pick instead');
    if (await pick.isVisible()) await pick.click();
    await expectNoLeak(page, 'Boss Fight');
  });
});

test.describe('Boss Fight spelling tiles', () => {
  test('do not name their letters in accessible alt text', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-23T09:00:00') });
    await seedMathRandom(page, 1);
    await page.addInitScript((record) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('handson.progress', JSON.stringify(record));
      }
    }, { ...SEED, lessons: { ...SEED.lessons, 'alphabet-a-m': [1, 2, 3] } });
    await page.goto('/?module=alphabet-a-m');
    await button(page, 'Start Boss Fight').click();
    await page.getByLabel('Relaxed timing (no timer)').check();
    await button(page, 'Start Boss Fight').click();
    const promptHeading = page.locator('#exercise-prompt');
    await expect(promptHeading).toBeVisible();
    while (!/^Fingerspell /.test((await promptHeading.textContent()) ?? '')) {
      const pick = button(page, 'No camera? Pick instead');
      if (await pick.isVisible()) await pick.click();
      await answer(page, true);
    }
    await expectNoLeak(page, 'Boss Fight spelling tiles');
  });
});
