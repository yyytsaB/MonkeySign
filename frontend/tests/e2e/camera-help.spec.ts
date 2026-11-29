import { answerCameraOfferMyself, expect, test, type Page } from './support/fixtures';
import { stubCamera } from './support/cameraStubs';
import { tabTo } from './support/keyboard';
import { answer, finishLesson, prompt } from './support/lessonSteps';
import { seedMathRandom } from './support/seededRandom';

// Every camera screen says why the camera failed and opens Camera help under its privacy notice.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const helpToggle = (page: Page) => page.getByRole('button', { name: 'Camera help', exact: true });
const BUSY = 'Another app is using the camera (Zoom, Meet, Messenger…). Close it and try again';
const BUSY_STEP = 'Close Zoom, Google Meet, Messenger, the Windows Camera app or another browser that uses the camera, then try again.';

async function seedAlphabetCleared(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(
      'handson.progress',
      JSON.stringify({ v: 1, lessons: {}, cleared: ['alphabet-a-m', 'alphabet-n-z'], signs: {}, streak: { current: 0, best: 0, last: null }, speedrunBest: { timed: 0, relaxed: 0 } }),
    );
  });
}

test.describe('camera help', () => {
  test('Practice: before any failure Camera help is there but closed; a busy camera says so and opens it', async ({ page }) => {
    await stubCamera(page, { gum: 'busy' });
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await expect(helpToggle(page)).toBeVisible();
    await expect(page.getByText(BUSY_STEP)).toBeHidden();
    await button(page, 'Enable camera').click();
    await expect(page.getByRole('status')).toHaveText(`${BUSY}, or use Camera-Free Self-Check Mode.`);
    await expect(helpToggle(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(BUSY_STEP)).toBeVisible();
    await expect(button(page, 'Try camera again')).toBeVisible();
  });

  test('a lesson camera step and the lesson camera choice name the reason too', async ({ page }) => {
    await stubCamera(page, { gum: 'busy' });
    await page.goto('/?module=alphabet-a-m');
    await answerCameraOfferMyself(page);
    await button(page, 'Start Lesson 1').click();
    await button(page, 'Use the camera').click();
    const choice = page.getByRole('region', { name: 'Camera for this lesson' });
    await expect(choice).toContainText(`${BUSY}, or carry on without it.`);
    await expect(choice.getByText(BUSY_STEP)).toBeVisible();

    await page.goto('/?module=alphabet-a-m'); // a fresh visit: the camera is offered again
    await button(page, 'Start Lesson 1').click();
    await button(page, 'Decide later').click(); // then a step's own camera check names the reason too
    await button(page, 'Try it').click();
    await button(page, 'Enable camera').click();
    await expect(page.getByText(`${BUSY}.`, { exact: true })).toBeVisible();
    await expect(page.getByText(BUSY_STEP)).toBeVisible();
  });

  test('the Alphabet Finale and the team alphabet run name the reason too', async ({ page }) => {
    await stubCamera(page, { gum: 'deny' });
    await seedAlphabetCleared(page);
    await page.goto('/');
    await button(page, 'Open Alphabet Finale').click();
    await button(page, 'Enable camera').click();
    await expect(page.getByRole('status')).toHaveText('Camera permission was denied. Allow camera access for this site and try again.');
    await expect(page.getByText('In Chrome or Edge, select the icon at the left of the address bar', { exact: false })).toBeVisible();

    await page.goto('/?alphabetRun=1');
    await button(page, 'Enable camera').click();
    await expect(page.getByRole('status')).toHaveText('Camera permission was denied. Allow camera access for this site and try again.');
    await expect(helpToggle(page)).toHaveAttribute('aria-expanded', 'true');
  });

  test('the Fingerspell Speedrun and a Boss Fight "sign it" prompt name the reason too', async ({ page }) => {
    await stubCamera(page, { gum: 'busy' });
    await seedMathRandom(page, 1);
    await page.clock.install({ time: new Date('2026-11-23T08:00:00') }); // the timers stand still
    await page.goto('/');
    await button(page, 'Open Fingerspell Speedrun').click();
    await button(page, 'Start Speedrun').click();
    await button(page, 'Spell with the camera').click();
    await button(page, 'Enable camera').click();
    await expect(page.getByText(`${BUSY}.`, { exact: true })).toBeVisible();
    await expect(page.getByText(BUSY_STEP)).toBeVisible();

    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await button(page, 'Start Boss Fight').click();
    await button(page, 'Start Boss Fight').click();
    for (let i = 0; i < 10 && !/^Sign “/.test((await prompt(page).textContent()) ?? ''); i++) await answer(page, true);
    await expect(prompt(page)).toHaveText(/^Sign “/);
    await button(page, 'Enable camera').click();
    await expect(page.getByText(`${BUSY}.`, { exact: true })).toBeVisible();
    await expect(page.getByText(BUSY_STEP)).toBeVisible();
  });
});

for (const theme of ['standard', 'high-contrast'] as const) {
  test(`Camera help opens and closes by keyboard (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('handson.theme', t), theme);
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await tabTo(page, helpToggle(page));
    await page.keyboard.press('Enter');
    await expect(helpToggle(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(BUSY_STEP)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText(BUSY_STEP)).toBeHidden();
    await expect(helpToggle(page)).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
  });
}
