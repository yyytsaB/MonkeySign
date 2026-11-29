import { expect, test, type Locator, type Page } from './support/fixtures';
import { kindOf, skipIntros, solve, start } from './support/lessonSteps';
import { framed, injectLandmarks, letterA, observations } from './support/practiceFixtures';

// One camera view: while the camera runs, the hand guide is drawn over the live picture (same box, same mirror),
// like a pose overlay, on every camera screen. Nothing is saved: the drawing lives only in the browser.
const guide = (page: Page) => page.getByRole('img', { name: 'Target and live hand guide' });
const video = (page: Page) => page.locator('video.mirrored-preview:not([hidden])');

async function expectOverlaid(canvas: Locator, picture: Locator) {
  await expect(picture).toBeVisible();
  await expect(canvas).toBeVisible();
  const [c, v] = [await canvas.boundingBox(), await picture.boundingBox()];
  expect(c && v).toBeTruthy();
  for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(c![key] - v![key])).toBeLessThanOrEqual(1);
}

test.describe('the hand guide is drawn over the live camera picture', () => {
  test('Practice: before the camera the guide stands alone; once running it covers the camera picture', async ({ page }) => {
    await injectLandmarks(page, observations(3, framed(letterA)));
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await expect(guide(page)).toBeVisible(); // the empty 320x240 guide at the notice
    await expect(video(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expectOverlaid(guide(page), video(page));
  });

  test('lesson Try it: the guide covers the camera picture', async ({ page }) => {
    await injectLandmarks(page, observations(3, framed(letterA)));
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await page.getByRole('button', { name: 'Try it', exact: true }).click();
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expectOverlaid(guide(page), video(page));
  });

  test('alphabet run: the guide covers the camera picture', async ({ page }) => {
    await injectLandmarks(page, observations(3, framed(letterA)));
    await page.goto('/?alphabetRun=1');
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expectOverlaid(guide(page), video(page));
  });

  test('over a camera picture, the live hand is thick and bright on a dark outline with joint dots; the target goes once completed', async ({ page }) => {
    await page.addInitScript(() => {
      // Records each guide frame: strokes (colour, width, dashed) and filled joint dots, split at each clear.
      const w = window as unknown as { __frames: { strokes: { color: string; width: number; dashed: boolean }[]; dots: number }[] };
      w.__frames = [];
      const proto = CanvasRenderingContext2D.prototype;
      const clear = proto.clearRect;
      proto.clearRect = function (this: CanvasRenderingContext2D, ...a: [number, number, number, number]) {
        w.__frames.push({ strokes: [], dots: 0 });
        return clear.apply(this, a);
      };
      const stroke: (this: CanvasRenderingContext2D, path?: Path2D) => void = proto.stroke;
      proto.stroke = function (this: CanvasRenderingContext2D, path?: Path2D) {
        w.__frames.at(-1)?.strokes.push({ color: String(this.strokeStyle), width: this.lineWidth, dashed: this.getLineDash().length > 0 });
        return path ? stroke.call(this, path) : stroke.call(this);
      };
      const fill = proto.fill as (this: CanvasRenderingContext2D, ...a: unknown[]) => void;
      proto.fill = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
        const frame = w.__frames.at(-1);
        if (frame) frame.dots += 1;
        return fill.apply(this, a);
      } as typeof proto.fill;
    });
    await injectLandmarks(page, observations(6, framed(letterA)));
    await page.goto('/?module=alphabet-a-m&practice=alphabet-a');
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.getByText('Phase: COMPLETED', { exact: true })).toBeVisible();
    const frames = await page.evaluate(
      () => (window as unknown as { __frames: { strokes: { color: string; width: number; dashed: boolean }[]; dots: number }[] }).__frames,
    );
    const drawn = frames.filter((f) => f.strokes.length > 0);
    const aligning = drawn[0];
    expect(aligning.strokes.some((s) => s.dashed)).toBe(true); // the target, while there is something to match
    const live = aligning.strokes.filter((s) => !s.dashed);
    const outline = live.find((s) => s.color === '#000000');
    const bright = live.find((s) => s.color !== '#000000');
    expect(outline && bright).toBeTruthy();
    expect(bright!.width).toBeGreaterThanOrEqual(3);
    expect(outline!.width).toBeGreaterThan(bright!.width);
    expect(aligning.dots).toBeGreaterThanOrEqual(21); // a dot on every joint
    expect(drawn.at(-1)!.strokes.some((s) => s.dashed)).toBe(false); // completed: only your hand remains
  });

  test('lesson Sign it from memory: your hand is drawn over the camera, the target is not (it would give the answer away)', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __dashed: boolean[] };
      w.__dashed = [];
      const stroke: (this: CanvasRenderingContext2D, path?: Path2D) => void = CanvasRenderingContext2D.prototype.stroke;
      CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, path?: Path2D) {
        w.__dashed.push(this.getLineDash().length > 0);
        return path ? stroke.call(this, path) : stroke.call(this);
      };
    });
    await injectLandmarks(page, observations(3, framed(letterA)));
    await page.goto('/?module=alphabet-a-m');
    await start(page, 1).click();
    await skipIntros(page, 5);
    while ((await kindOf(page)) !== 'SIGN') await solve(page);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expectOverlaid(guide(page), video(page));
    await expect.poll(() => page.evaluate(() => (window as unknown as { __dashed: boolean[] }).__dashed.length)).toBeGreaterThan(0);
    const dashed = await page.evaluate(() => (window as unknown as { __dashed: boolean[] }).__dashed);
    expect(dashed.every((d) => !d)).toBe(true); // only the learner's own (solid) hand
  });
});
