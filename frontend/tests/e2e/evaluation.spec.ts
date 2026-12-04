import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './support/fixtures';
import { tabTo } from './support/keyboard';
import { signs } from './support/lessonSteps';

// The unlinked evaluation page (?evaluation=1): Pre-Test, SUS and Post-Test for one participant, answered by keyboard
// only, then exported as a local CSV. Nothing is stored and nothing leaves the page.
interface Item {
  signId: string;
  options: string[];
}
const content: { items: Item[] } = JSON.parse(readFileSync(new URL('../../src/content/evaluation.json', import.meta.url), 'utf8'));

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const fieldset = (page: Page, n: number) => page.locator('fieldset').nth(n);

/** Answers question `n` (0-based) by keyboard: Tab to its group, then the arrow keys to option `index` (Space for the first). */
async function choose(page: Page, n: number, index: number) {
  await tabTo(page, fieldset(page, n).getByRole('radio').first());
  if (index === 0) await page.keyboard.press('Space');
  else for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  await expect(fieldset(page, n).getByRole('radio').nth(index)).toBeChecked();
}

async function watchEffects(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __writes: string[] };
    w.__writes = [];
    for (const method of ['setItem', 'removeItem', 'clear'] as const) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (this: Storage, ...args: never[]) {
        w.__writes.push(method);
        return (original as (...a: unknown[]) => unknown).apply(this, args);
      };
    }
  });
  const outside: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' || new URL(r.url()).hostname !== '127.0.0.1') outside.push(`${r.method()} ${r.url()}`);
  });
  return {
    outside,
    writes: () => page.evaluate(() => (window as unknown as { __writes: string[] }).__writes),
  };
}

// The evaluation page reads and writes no storage: start from an empty browser (no welcome answers either).
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('evaluation page', () => {
  test('Pre-Test, SUS and Post-Test by keyboard, then Export CSV saves exactly the answers', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-23T09:00:00'));
    const effects = await watchEffects(page);
    await page.goto('/?evaluation=1');
    await expect(page.getByRole('heading', { level: 1, name: 'Evaluation' })).toBeFocused();
    await expect(page.getByText(/Answers are kept only on this page until you press Export CSV\. Closing the tab loses them\./)).toBeVisible();
    await expect(page.getByText(/Draft sign list/)).toHaveCount(0);
    await expect(button(page, 'Pre-Test')).toBeDisabled(); // a participant code first
    await expect(button(page, 'Export CSV')).toBeDisabled();

    await tabTo(page, page.getByLabel('Participant code'));
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown'); // Choose a code -> P01 -> P02 -> P03
    await expect(page.getByLabel('Participant code')).toHaveValue('P03');

    // Pre-Test: option (n mod 4) for question n.
    await tabTo(page, button(page, 'Pre-Test'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Pre-Test — P03' })).toBeFocused();
    await expect(page.getByText('Pick what each sign means.', { exact: true })).toBeVisible();
    await expect(button(page, 'Save answers')).toBeDisabled();
    const preIndex = content.items.map((_, n) => n % 4);
    for (const [n, index] of preIndex.entries()) await choose(page, n, index);
    await expect(page.getByText('10 of 10 answered', { exact: true })).toBeVisible();
    await tabTo(page, button(page, 'Save answers'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText('Pre-Test saved on this page.');
    await expect(button(page, 'Pre-Test')).toBeFocused();

    // SUS: the answers 4 2 5 1 3 3 4 2 5 1 (score 80).
    const sus = [4, 2, 5, 1, 3, 3, 4, 2, 5, 1];
    await tabTo(page, button(page, 'SUS questionnaire'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'SUS questionnaire — P03' })).toBeFocused();
    for (const [n, answer] of sus.entries()) await choose(page, n, answer - 1);
    await tabTo(page, button(page, 'Save answers'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'SUS questionnaire')).toBeFocused();

    // Post-Test: every answer right.
    await tabTo(page, button(page, 'Post-Test'));
    await page.keyboard.press('Enter');
    const postIndex = content.items.map((item) => item.options.indexOf(item.signId));
    for (const [n, index] of postIndex.entries()) await choose(page, n, index);
    await tabTo(page, button(page, 'Save answers'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Post-Test')).toBeFocused();

    // Export: the file holds exactly the answers, with the participant code, no other column.
    const expected = [
      'participant,stage,item,answer,score',
      ...content.items.map((item, n) => `P03,PRE,${item.signId},${item.options[preIndex[n]]},${item.options[preIndex[n]] === item.signId ? 1 : 0}`),
      ...content.items.map((item) => `P03,POST,${item.signId},${item.signId},1`),
      ...sus.map((answer, n) => `P03,SUS,sus-${n + 1},${answer},${n % 2 === 0 ? answer - 1 : 5 - answer}`),
      'P03,SUS,sus-score,80,80',
    ].join('\r\n') + '\r\n';
    await tabTo(page, button(page, 'Export CSV'));
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    expect(download.suggestedFilename()).toBe('monkeysign-evaluation-P03-2026-11-23.csv');
    const saved = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of saved) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString('utf8')).toBe(expected);
    await expect(page.getByRole('status')).toContainText('Export started: monkeysign-evaluation-P03-2026-11-23.csv');

    // Start next participant: memory is cleared.
    await tabTo(page, button(page, 'Start next participant'));
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Participant code')).toHaveValue('');
    await expect(page.getByRole('status')).toContainText('The previous answers are gone from this page.');
    await expect(button(page, 'Export CSV')).toBeDisabled();
    await expect(page.getByText('Not done yet')).toHaveCount(3);

    // Nothing was written to storage, and nothing but the app's own files was requested.
    expect(await effects.writes()).toEqual([]);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    expect(effects.outside).toEqual([]);
  });

  test('a part cannot be saved until every question is answered, and Back without saving keeps nothing', async ({ page }) => {
    await page.goto('/?evaluation=1');
    await page.getByLabel('Participant code').selectOption('P01');
    await button(page, 'Pre-Test').click();
    await choose(page, 0, 1);
    await expect(page.getByText('1 of 10 answered', { exact: true })).toBeVisible();
    await expect(button(page, 'Save answers')).toBeDisabled();
    await button(page, 'Back without saving').click();
    await expect(button(page, 'Pre-Test')).toBeFocused();
    await expect(page.getByText('Not done yet')).toHaveCount(3);
    await expect(button(page, 'Export CSV')).toBeDisabled();
    await button(page, 'Pre-Test').click();
    await expect(page.getByText('0 of 10 answered', { exact: true })).toBeVisible();
  });

  test('is not reachable from the app: nothing on the home page links or points to it', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('a[href*="evaluation"]')).toHaveCount(0);
    await expect(page.getByText(/evaluation/i)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Evaluation' })).toHaveCount(0);
  });

  // The picture or video is the question: nothing a learner or a screen reader gets from it, apart from the option labels,
  // may name the answer (a Pre/Post-Test where the alt text says "Letter A" measures nothing).
  for (const form of ['Pre-Test', 'Post-Test'] as const) {
    test(`${form}: no picture, video, title or other text in a question names its answer`, async ({ page }) => {
      await page.goto('/?evaluation=1');
      await page.getByLabel('Participant code').selectOption('P01');
      await button(page, form).click();
      for (const [n, item] of content.items.entries()) {
        const sign = signs.find((s) => s.id === item.signId)!;
        const seen = await fieldset(page, n).evaluate((box) => {
          const copy = box.cloneNode(true) as HTMLElement;
          copy.querySelectorAll('label').forEach((label) => label.remove()); // the option labels are meant to name signs
          const names = Array.from(copy.querySelectorAll('[alt], [title], [aria-label], [aria-labelledby], track')).flatMap((el) => [
            el.getAttribute('alt'),
            el.getAttribute('title'),
            el.getAttribute('aria-label'),
            el.tagName === 'TRACK' ? `track ${el.getAttribute('label') ?? ''} ${el.getAttribute('src') ?? ''}` : null,
          ]);
          return { text: copy.textContent ?? '', names: names.filter((x): x is string => Boolean(x)), media: copy.querySelectorAll('img, video').length };
        });
        expect(seen.media, `question ${n + 1} shows its sign`).toBe(1);
        const everything = [seen.text, ...seen.names].join(' | ');
        // Whole words only, any case: "No" must not match inside "question", but must match "FSL sign for no".
        const words = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
        const named = (phrase: string) => words(everything).includes(words(phrase));
        expect(named(sign.englishMeaning), `question ${n + 1}: the meaning "${sign.englishMeaning}" in: ${everything}`).toBe(false);
        expect(named(sign.fslGloss) && sign.fslGloss.length > 1, `question ${n + 1}: the gloss "${sign.fslGloss}"`).toBe(false);
        expect(everything, `question ${n + 1}: the sign id`).not.toContain(sign.id);
        expect(seen.names.some((name) => /track/.test(name)), `question ${n + 1}: no caption track`).toBe(false);
      }
    });
  }
});

// The pictures and videos come from CC0 and CC BY 4.0 sources, so the page credits them. A credit that named a sign
// would hand over the answer, so it names the source and its licence only.
test.describe('evaluation page: credit line', () => {
  const credit = (page: Page) => page.getByText(/^Pictures and videos: /);
  const words = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  async function expectCredit(page: Page) {
    const text = (await credit(page).textContent()) ?? '';
    expect(text, 'the CC0 source is credited with its licence').toContain('CC0');
    expect(text, 'the CC BY 4.0 source is credited with its licence').toContain('CC BY 4.0');
    for (const sign of signs) {
      expect(words(text).includes(words(sign.englishMeaning)), `the credit names "${sign.englishMeaning}": ${text}`).toBe(false);
      expect(words(text).includes(words(sign.id)), `the credit names the id "${sign.id}": ${text}`).toBe(false);
    }
  }

  test('the start screen credits its sources by name and licence, without naming a sign', async ({ page }) => {
    await page.goto('/?evaluation=1');
    await expect(credit(page)).toHaveCount(1);
    await expectCredit(page);
  });

  for (const form of ['Pre-Test', 'Post-Test'] as const) {
    test(`${form}: the credit line shows under the notice and names no sign`, async ({ page }) => {
      await page.goto('/?evaluation=1');
      await page.getByLabel('Participant code').selectOption('P01');
      await button(page, form).click();
      await expect(credit(page)).toHaveCount(1);
      await expectCredit(page);
    });
  }

  test('the SUS questionnaire shows no pictures, so no credit line', async ({ page }) => {
    await page.goto('/?evaluation=1');
    await page.getByLabel('Participant code').selectOption('P01');
    await button(page, 'SUS questionnaire').click();
    await expect(credit(page)).toHaveCount(0);
  });
});

// "Start next participant" and "Exit evaluation" lose the answers held in memory. When something is saved and not exported
// yet, each asks first.
test.describe('evaluation page: leaving with unexported answers', () => {
  const group = (page: Page) => page.getByRole('group', { name: /Answers for P01 are not exported yet\. Clear them anyway\?/ });

  /** Answers every question of a part with its first option (mouse), saves it, and is back on the start screen. */
  async function savePart(page: Page, name: string) {
    await button(page, name).click();
    const boxes = page.locator('fieldset');
    for (let n = 0; n < (await boxes.count()); n++) await boxes.nth(n).getByRole('radio').first().check();
    await button(page, 'Save answers').click();
    await expect(page.getByRole('status')).toHaveText(`${name} saved on this page.`);
  }
  async function exportFile(page: Page) {
    const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Export CSV').click()]);
    expect(download.suggestedFilename()).toMatch(/^monkeysign-evaluation-P01-/);
  }
  async function openWithPre(page: Page) {
    await page.goto('/?evaluation=1');
    await page.getByLabel('Participant code').selectOption('P01');
    await savePart(page, 'Pre-Test');
  }

  test('saved but not exported: the click asks first, with Cancel focused', async ({ page }) => {
    await openWithPre(page);
    await button(page, 'Start next participant').click();
    await expect(group(page)).toBeVisible();
    await expect(button(page, 'Clear answers')).toBeVisible();
    await expect(button(page, 'Cancel')).toBeFocused();
    await expect(page.getByText('Saved on this page', { exact: true })).toHaveCount(1); // nothing is cleared yet
    await expect(page.getByLabel('Participant code')).toHaveValue('P01');
  });

  test('Cancel keeps the answers: focus returns to Start next participant and Export still works', async ({ page }) => {
    await openWithPre(page);
    await button(page, 'Start next participant').click();
    await button(page, 'Cancel').click();
    await expect(group(page)).toHaveCount(0);
    await expect(button(page, 'Start next participant')).toBeFocused();
    await expect(page.getByText('Saved on this page', { exact: true })).toHaveCount(1);
    await exportFile(page);
  });

  test('Escape acts like Cancel, and does nothing when the question is not open', async ({ page }) => {
    await openWithPre(page);
    await page.keyboard.press('Escape'); // no question open: nothing happens
    await expect(page.getByText('Saved on this page', { exact: true })).toHaveCount(1);
    await button(page, 'Start next participant').click();
    await page.keyboard.press('Escape');
    await expect(group(page)).toHaveCount(0);
    await expect(button(page, 'Start next participant')).toBeFocused();
    await expect(page.getByText('Saved on this page', { exact: true })).toHaveCount(1);
    await expect(page.getByLabel('Participant code')).toHaveValue('P01');
  });

  test('Clear answers wipes everything, without any storage write', async ({ page }) => {
    const effects = await watchEffects(page);
    await openWithPre(page);
    await button(page, 'Start next participant').click();
    await button(page, 'Clear answers').click();
    await expect(page.getByLabel('Participant code')).toHaveValue('');
    await expect(page.getByText('Not done yet')).toHaveCount(3);
    await expect(button(page, 'Export CSV')).toBeDisabled();
    await expect(page.getByRole('status')).toContainText('The previous answers are gone from this page.');
    await expect(page.getByRole('heading', { level: 1, name: 'Evaluation' })).toBeFocused();
    expect(await effects.writes()).toEqual([]);
  });

  test('after an export the click clears at once, and a new save brings the question back', async ({ page }) => {
    await openWithPre(page);
    await exportFile(page);
    await button(page, 'Start next participant').click();
    await expect(group(page)).toHaveCount(0);
    await expect(page.getByLabel('Participant code')).toHaveValue('');

    await page.getByLabel('Participant code').selectOption('P01');
    await savePart(page, 'Pre-Test');
    await exportFile(page);
    await savePart(page, 'Post-Test'); // saved after the export: not exported yet
    await button(page, 'Start next participant').click();
    await expect(group(page)).toBeVisible();
  });

  test('with nothing saved the click clears at once', async ({ page }) => {
    await page.goto('/?evaluation=1');
    await page.getByLabel('Participant code').selectOption('P01');
    await button(page, 'Start next participant').click();
    await expect(page.getByRole('group')).toHaveCount(0);
    await expect(page.getByLabel('Participant code')).toHaveValue('');
  });

  // Exit evaluation: the header link back to the app.
  const exitLink = (page: Page) => page.getByRole('link', { name: 'Exit evaluation', exact: true });
  const leaveGroup = (page: Page) => page.getByRole('group', { name: /Answers for P01 are not exported yet\. Leave anyway\?/ });
  async function expectInApp(page: Page) {
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' })).toBeVisible();
  }

  test('Exit asks first when answers are saved and not exported, with Cancel focused', async ({ page }) => {
    await openWithPre(page);
    await exitLink(page).click();
    await expect(leaveGroup(page)).toBeVisible();
    await expect(button(page, 'Leave')).toBeVisible();
    await expect(button(page, 'Cancel')).toBeFocused();
    await expect(page).toHaveURL(/evaluation=1/); // still on the page
    await expect(page.getByText('Saved on this page', { exact: true })).toHaveCount(1);
  });

  test('Cancel and Escape keep everything and return focus to the Exit link', async ({ page }) => {
    await openWithPre(page);
    await exitLink(page).click();
    await button(page, 'Cancel').click();
    await expect(leaveGroup(page)).toHaveCount(0);
    await expect(exitLink(page)).toBeFocused();
    await expect(page.getByText('Saved on this page', { exact: true })).toHaveCount(1);
    await expect(page.getByLabel('Participant code')).toHaveValue('P01');

    await exitLink(page).click();
    await page.keyboard.press('Escape');
    await expect(leaveGroup(page)).toHaveCount(0);
    await expect(exitLink(page)).toBeFocused();
    await expect(page.getByText('Saved on this page', { exact: true })).toHaveCount(1);
    await exportFile(page); // the answers are still there to export
  });

  test('Leave goes to the app', async ({ page }) => {
    await openWithPre(page);
    await exitLink(page).click();
    await button(page, 'Leave').click();
    await expectInApp(page);
  });

  test('after an export, Exit goes straight to the app', async ({ page }) => {
    await openWithPre(page);
    await exportFile(page);
    await exitLink(page).click();
    await expectInApp(page);
  });

  test('with nothing saved, Exit goes straight to the app', async ({ page }) => {
    await page.goto('/?evaluation=1');
    await page.getByLabel('Participant code').selectOption('P01');
    await exitLink(page).click();
    await expectInApp(page);
  });
});
