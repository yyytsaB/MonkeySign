import { expect, test, type Page } from './support/fixtures';
import { lowContrast, smallTargets } from './support/a11yMeasure';
import { tabTo } from './support/keyboard';

// Sign Dictionary: look up any sign from the home page, open its practice, and come back to the same results.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 2, name: 'Sign Dictionary' });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search signs' });
const moduleFilter = (page: Page) => page.getByRole('combobox', { name: 'Module' });
const count = (page: Page) => page.locator('#dictionary-count');
const cards = (page: Page) => page.getByRole('article');

async function open(page: Page) {
  await page.goto('/');
  await button(page, 'Sign Dictionary').click();
  await expect(heading(page)).toBeFocused();
}

test.describe('Sign Dictionary', () => {
  test('the whole Sign Dictionary row on the home page opens it, not only its words (user audit, Nov 29)', async ({ page }) => {
    await page.goto('/');
    const row = (await page.locator('.dictionary-row').boundingBox())!;
    await page.mouse.click(row.x + row.width - 16, row.y + row.height / 2); // the chevron end of the row
    await expect(page.getByRole('heading', { level: 2, name: 'Sign Dictionary' })).toBeVisible();
  });

  test('lists every sign, then narrows by word and by module', async ({ page }) => {
    await open(page);
    await expect(count(page)).toHaveText('36 signs');
    await search(page).fill('salamat');
    await expect(count(page)).toHaveText('1 sign');
    await expect(cards(page)).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 3, name: 'THANK-YOU' })).toBeVisible();

    await search(page).fill('');
    await moduleFilter(page).selectOption({ label: 'Common Phrases' });
    await expect(count(page)).toHaveText('7 signs');
    await search(page).fill('n');
    await expect(count(page)).toHaveText('0 signs'); // Letter N is not a common phrase
    await expect(page.getByText('No signs match. Try the English or Filipino word, or one letter.')).toBeVisible();
  });

  test('Practice from a result, then Back, returns to the same results with focus on that button', async ({ page }) => {
    await open(page);
    await search(page).fill('salamat');
    await button(page, 'Practice Thank you').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Practice Thank you' })).toBeVisible();
    await button(page, 'Back to references').click();
    await expect(heading(page)).toBeVisible();
    await expect(search(page)).toHaveValue('salamat');
    await expect(button(page, 'Practice Thank you')).toBeFocused();

    await search(page).fill('letter b');
    await button(page, 'Practice Letter B').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Practice Letter B' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button(page, 'Practice Letter B')).toBeFocused();
    await expect(search(page)).toHaveValue('letter b');
  });

  test('Escape and Back return to the home page with focus on Sign Dictionary', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Escape');
    await expect(button(page, 'Sign Dictionary')).toBeFocused();
    await button(page, 'Sign Dictionary').click();
    await button(page, 'Back').click();
    await expect(button(page, 'Sign Dictionary')).toBeFocused();
  });
});

for (const theme of ['standard', 'high-contrast'] as const) {
  test(`Sign Dictionary by keyboard, readable, with 44 px targets (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('handson.theme', t), theme);
    await page.goto('/');
    await tabTo(page, button(page, 'Sign Dictionary'));
    await page.keyboard.press('Enter');
    await expect(heading(page)).toBeFocused();
    await tabTo(page, search(page));
    await page.keyboard.type('umaga');
    await expect(count(page)).toHaveText('1 sign');
    expect((await smallTargets(page, 44)).failures).toEqual([]);
    const [normal, large] = theme === 'standard' ? [4.5, 3] : [7, 4.5];
    expect((await lowContrast(page, normal, large)).failures).toEqual([]);
    await tabTo(page, button(page, 'Practice Good morning'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name: 'Practice Good morning' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
  });
}
