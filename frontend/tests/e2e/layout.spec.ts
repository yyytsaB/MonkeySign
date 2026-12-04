import { expect, test, type Page } from './support/fixtures';
import { cont, finishLesson, prompt, solve, start, status } from './support/lessonSteps';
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
  test('a loading screen and the lesson-complete screen sit in the middle of the window, not at its top (user review, Dec 1)', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.goto('/?module=everyday-greetings');
    // Hold the lesson's code back, so its loading screen stays up to be measured.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/LessonView.tsx*', async (route) => {
      await held;
      await route.continue();
    });
    await start(page, 1).click();
    const loading = page.locator('.loading');
    await expect(loading).toBeVisible();
    const middle = (el: Element) => {
      const parts = [...el.children].map((c) => c.getBoundingClientRect());
      return (Math.min(...parts.map((b) => b.top)) + Math.max(...parts.map((b) => b.bottom))) / 2;
    };
    expect(Math.abs((await loading.evaluate(middle)) - 840 / 2)).toBeLessThan(4);
    release();
    while (!/ complete — /.test((await status(page).textContent()) ?? '')) {
      if ((await prompt(page).count()) === 0) await cont(page).click();
      else await solve(page);
    }
    const { done, between } = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const d = box('.lesson-done');
      return { done: (d.top + d.bottom) / 2, between: (box('.lesson-topbar').bottom + box('.lesson-screen .step-actions').top) / 2 };
    });
    expect(Math.abs(done - between)).toBeLessThan(6); // the top bar keeps its 8 px margin below it
  });

  test("a phone: the quiz result sits in the middle, like a finished lesson's, its retry centred (user review, Dec 4)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await page.getByRole('button', { name: 'Start Module quiz', exact: true }).click();
    while (!(await page.getByRole('heading', { level: 3, name: 'Quiz result' }).isVisible())) {
      await solve(page);
    }
    const { done, between, retry, column } = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const d = box('.quiz-done');
      const r = [...document.querySelectorAll('.quiz-done > button')].at(-1)!.getBoundingClientRect();
      return {
        done: (d.top + d.bottom) / 2,
        between: (box('.lesson-topbar').bottom + box('.lesson-screen .step-actions').top) / 2,
        retry: (r.left + r.right) / 2,
        column: (d.left + d.right) / 2,
      };
    });
    expect(Math.abs(done - between)).toBeLessThan(6);
    expect(Math.abs(retry - column)).toBeLessThan(2);
  });

  test('a phone: a button alone on its row is centred, and a screen intro stacks centred (user review, Dec 4)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepare(page);
    const offCentre = (name: string) =>
      page.getByRole('button', { name, exact: true }).evaluate((b) => {
        const p = b.parentElement!;
        const s = getComputedStyle(p);
        const r = p.getBoundingClientRect();
        const left = r.left + parseFloat(s.paddingLeft);
        const right = r.right - parseFloat(s.paddingRight);
        const own = b.getBoundingClientRect();
        return Math.abs((own.left + own.right) / 2 - (left + right) / 2);
      });
    const open = (name: string) => SCREENS.find((s) => s.name === name)!.open(page);
    await open('Boss Fight start (with boosters)');
    expect(await offCentre('Start Boss Fight')).toBeLessThan(2);
    await open('Alphabet Finale start');
    expect(await offCentre('Enable camera')).toBeLessThan(2);
    await open('practice page');
    for (const name of ['Enable camera', 'Practice with left hand', 'Switch to Self-Check Mode (No Camera)']) expect(await offCentre(name), name).toBeLessThan(2);
    await open('module page');
    expect(await offCentre('Back to modules')).toBeLessThan(2);
  });

  test('a phone: Mon on the bottom bar never stands over an answer, scrolled or not (found Dec 3)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?module=common-phrases');
    await start(page, 1).click();
    /** Answers Mon's art covers where they show above the bar (below its top edge the bar itself hides them). */
    const covered = () =>
      page.evaluate(() => {
        const mon = document.querySelector('.step-actions .step-mon .mascot')?.getBoundingClientRect();
        const bar = document.querySelector('.step-actions')?.getBoundingClientRect();
        if (!mon || !bar) return [];
        return [...document.querySelectorAll<HTMLElement>('.choices button')]
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return r.height > 0 && Math.min(r.bottom, bar.top) > mon.top + 1 && r.top < bar.top && r.left < mon.right && r.right > mon.left;
          })
          .map((b) => b.textContent);
      });
    let questions = 0;
    while (!/ complete — /.test((await status(page).textContent()) ?? '') && questions < 4) {
      if ((await prompt(page).count()) === 0) {
        await cont(page).click();
        continue;
      }
      if ((await page.locator('.choices button').count()) > 0) {
        questions += 1;
        expect(await covered(), 'at the top of the step').toEqual([]);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        expect(await covered(), 'scrolled to the end').toEqual([]);
      }
      await solve(page);
    }
    expect(questions).toBeGreaterThan(0);
  });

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

  test('at 320 px: populated Home header tools stay on one row and the dictionary teaser does not clip', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await prepare(page);
    await page.goto('/');
    const tops = await page.locator('.app-header .header-tools > :not(.tools-divider)').evaluateAll((els) =>
      els.filter((el) => getComputedStyle(el).display !== 'none').map((el) => Math.round(el.getBoundingClientRect().top)),
    );
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(4);
    const teaser = await page.locator('.dictionary-row span').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(teaser.scrollWidth).toBeLessThanOrEqual(teaser.clientWidth + 1);
    await expectTallButtons(page);
    await expectNoHorizontalScroll(page);
  });
});
