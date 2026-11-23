import { expect, test, type Page } from '@playwright/test';

/** Every visible button is a comfortable target (at least 44 px tall). */
async function expectTallButtons(page: Page) {
  const heights = await page
    .getByRole('button')
    .evaluateAll((els) => els.filter((el) => (el as HTMLElement).offsetParent !== null).map((el) => [el.textContent, el.getBoundingClientRect().height]));
  for (const [name, height] of heights) expect(height, `button "${name}"`).toBeGreaterThanOrEqual(44);
}
/** No sideways scrolling: the page fits the window width. */
const expectNoHorizontalScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

const SCREENS = [
  ['dashboard', '/'],
  ['module page', '/?module=alphabet-a-m'],
  ['practice page', '/?module=alphabet-a-m&practice=alphabet-a'],
  ['self-check video page', '/?module=everyday-greetings&practice=good-morning'],
] as const;

test.describe('low-fidelity layout', () => {
  test('a header holds the title and High contrast; content sits in a centred column', async ({ page }) => {
    // Dashboard layout (Nov 23): home and module pages use a wider centred column; activities a narrower one.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const header = page.getByRole('banner');
    await expect(header.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'High contrast', exact: true })).toBeVisible();
    const main = await page.getByRole('main').boundingBox();
    expect(main).not.toBeNull();
    expect(main!.width).toBeLessThanOrEqual(1120);
    expect(Math.abs(main!.x - (1280 - main!.x - main!.width))).toBeLessThanOrEqual(2); // centred
  });

  for (const [name, url] of SCREENS) {
    test(`${name}: buttons are at least 44 px tall and nothing scrolls sideways at 360 px`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectTallButtons(page);
      await expectNoHorizontalScroll(page);
    });
  }

  test('a lesson step shows a progress bar and fits a scaled laptop window', async ({ page }) => {
    await page.setViewportSize({ width: 1093, height: 520 });
    await page.goto('/?module=alphabet-a-m');
    await page.getByRole('button', { name: 'Start Lesson 1', exact: true }).click();
    const bar = page.getByRole('progressbar', { name: 'Lesson progress' });
    await expect(bar).toHaveAttribute('value', '1');
    await expect(bar).toHaveAttribute('max', '18');
    // Like Duolingo, Continue stays on screen below a tall sign card, without scrolling.
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeInViewport();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(bar).toHaveAttribute('value', '2');
    await expect(page.getByText('Step 2 of 18', { exact: true })).toBeVisible();
    await expectTallButtons(page);
    await expectNoHorizontalScroll(page);
  });

  test('high contrast still applies with the layout', async ({ page }) => {
    await page.goto('/?module=alphabet-a-m');
    await page.getByRole('button', { name: 'High contrast', exact: true }).click();
    const colours = await page.evaluate(() => ({
      page: getComputedStyle(document.documentElement).backgroundColor,
      button: getComputedStyle(document.querySelector('main button') as Element).color,
    }));
    expect(colours).toEqual({ page: 'rgb(0, 0, 0)', button: 'rgb(255, 255, 255)' });
  });
});
