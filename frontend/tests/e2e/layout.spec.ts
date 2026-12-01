import { expect, test, type Page } from './support/fixtures';
import { finishLesson } from './support/lessonSteps';
import { prepare, SCREENS, widestOverflow } from './support/screens';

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

test.describe('low-fidelity layout', () => {
  test('a narrow screen: a pointer press on a path node opens it at once (its tip never pushes it away; Dec 1)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: new Date('2026-11-23T08:00:00') });
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1); // back on the module page, scrolled to Lesson 1
    await page.getByRole('button', { name: 'Start Module quiz', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Module quiz — Everyday Greetings' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Start Boss Fight', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Boss Fight — Everyday Greetings' })).toBeVisible();
  });

  test('the sidebar runs the full height of a long page, scrolled or not (user audit, Nov 29)', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.goto('/?module=alphabet-a-m'); // a long page: the path and every sign
    await page.mouse.wheel(0, 3000);
    await page.waitForTimeout(200);
    // The sidebar's own surface is under the bottom-left corner of the window, not the page background.
    const under = await page.evaluate(() => document.elementFromPoint(20, window.innerHeight - 4)?.closest('nav')?.getAttribute('aria-label') ?? null);
    expect(under).toBe('Main');
  });

  test('a header holds the title and High contrast; content sits in a centred column beside the navigation', async ({ page }) => {
    // Dashboard layout (Nov 23): home and module pages use a wider centred column; activities a narrower one.
    // Design pass (Nov 29): a sidebar navigation sits left of the content on wide screens.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const header = page.getByRole('banner');
    await expect(header.getByRole('heading', { level: 1, name: 'Learn Filipino Sign Language' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'High contrast', exact: true })).toBeVisible();
    const nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
    const main = await page.getByRole('main').boundingBox();
    expect(nav).not.toBeNull();
    expect(main).not.toBeNull();
    expect(main!.width).toBeLessThanOrEqual(1120);
    const left = nav!.x + nav!.width;
    expect(main!.x).toBeGreaterThanOrEqual(left);
    expect(Math.abs(main!.x - left - (1280 - main!.x - main!.width))).toBeLessThanOrEqual(2); // centred in the space beside the navigation
  });

  // R4: 320 px wide (the smallest phone width), every screen: no sideways scroll, buttons at least 44 px tall.
  for (const screen of SCREENS) {
    test(`${screen.name}: buttons are at least 44 px tall and nothing scrolls sideways at 320 px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await prepare(page);
      await screen.open(page);
      await expectTallButtons(page);
      const overflow = await widestOverflow(page);
      expect(overflow, overflow).toBe('');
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
    // The muted dark High contrast theme (design pass, Nov 29): charcoal page, alabaster text (16:1).
    expect(colours).toEqual({ page: 'rgb(22, 20, 19)', button: 'rgb(246, 242, 237)' });
  });
});
