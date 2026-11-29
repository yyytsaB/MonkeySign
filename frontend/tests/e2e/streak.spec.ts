import { expect, test, type Page } from './support/fixtures';
import { answer, cont, finishLesson } from './support/lessonSteps';

// The streak counts device-local days with a finished lesson, quiz, review or game (fake clock: no real days pass).
const summary = (page: Page) => page.getByRole('region', { name: 'Your progress' });
const day = (page: Page, date: string) => page.clock.setFixedTime(new Date(`${date}T09:00:00`));

async function finishQuiz(page: Page) {
  await page.getByRole('button', { name: 'Start Module quiz', exact: true }).click();
  for (let n = 0; n < 3; n++) {
    await answer(page, true);
    await cont(page).click();
  }
}

test('a lesson one day and a quiz the next make a 2-day streak; days away reset it and bore the mascot', async ({ page }) => {
  await day(page, '2026-11-23');
  await page.goto('/');
  await expect(summary(page)).toContainText('Streak: 0 days');
  await expect(summary(page)).toContainText('Signs mastered: 0 of 36');
  await expect(summary(page)).toContainText('Due for review today: 0');
  await expect(summary(page)).toContainText('Progress is saved in this browser on this device only');
  await page.getByRole('button', { name: 'Open Everyday Greetings', exact: true }).click();
  await finishLesson(page, 1);
  await day(page, '2026-11-24');
  await page.reload();
  await finishQuiz(page);
  await page.goto('/');
  await expect(summary(page)).toContainText('Streak: 2 days · Best: 2');
  await expect(summary(page)).not.toContainText('Mascot:');
  await day(page, '2026-11-27');
  await page.reload();
  await expect(summary(page)).toContainText('Streak: 0 days · Best: 2');
  await expect(summary(page)).toContainText(/Mascot: .+/);
  await expect(summary(page)).toContainText(/Due for review today: [1-9]/); // signs answered on day 1 are due again
});

test('Barya are earned from a lesson and a quiz and shown on the home page', async ({ page }) => {
  await day(page, '2026-11-23');
  await page.goto('/');
  await expect(summary(page)).toContainText('Barya: 0 (play coins, no real money)');
  await page.getByRole('button', { name: 'Open Everyday Greetings', exact: true }).click();
  await finishLesson(page, 1);
  await finishQuiz(page);
  await page.goto('/');
  await expect(summary(page)).toContainText('Barya: 18 (play coins, no real money)'); // 10 lesson + 5 new day + 3 right answers
});

// After 3 days away the bored mascot shows and the streak reads 0; one finished activity restarts it at 1 and the line goes.
const PINOY_AWAY = 'Huy, na-bore ako dito! Tara, review tayo ng signs mo.';
const CLASSROOM_AWAY = 'Welcome back. A short review will help you remember your signs.';
for (const [tone, line] of [['Pinoy', PINOY_AWAY], ['Classroom Mode', CLASSROOM_AWAY]] as const) {
  test(`${tone}: after days away the bored line shows, and an activity restarts the streak at 1 and clears it`, async ({ page }) => {
    await day(page, '2026-11-23');
    await page.goto('/');
    if (tone === 'Classroom Mode') await page.getByRole('button', { name: 'Classroom Mode', exact: true }).click();
    await page.getByRole('button', { name: 'Open Everyday Greetings', exact: true }).click();
    await finishLesson(page, 1);
    await day(page, '2026-11-27'); // three days with nothing finished
    await page.goto('/');
    await expect(summary(page)).toContainText('Streak: 0 days · Best: 1');
    await expect(summary(page)).toContainText(`Mascot: ${line}`);
    await page.goto('/?module=everyday-greetings');
    await finishQuiz(page);
    await page.goto('/');
    await expect(summary(page)).toContainText('Streak: 1 day · Best: 1');
    await expect(summary(page)).not.toContainText('Mascot:');
  });
}
