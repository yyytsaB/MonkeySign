import { expect, test, type Page } from '@playwright/test';
import { GREETING_SAMPLES } from '../../src/domain/pose/greetingSamples.testdata';
import { tabTo } from './support/keyboard';
import { cont, start } from './support/lessonSteps';
import type { RawLandmarkFrame as Frame } from '../../src/domain/content/catalog.types';
import { injectLandmarks } from './support/practiceFixtures';

// Motion practice journeys (Seam 7) with the DEV fixture tracker, using a team developer's real webcam start/end
// captures of Hello (numbers only) joined by a straight-line movement, 80ms apart.
const HELLO = GREETING_SAMPLES.hello[0];
const PROTOTYPE_MATCH = 'Prototype match complete — not a verified FSL result';
const THREE_STRIKES = 'Motion verification switched to Static Pose Fallback after 3 attempts.';
const MANUAL = 'Static Pose Fallback is active.';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const phase = (page: Page, name: string) => page.getByText(`Phase: ${name}`, { exact: true });
const mirror = (f: Frame): Frame => ({ ...f, landmarks: f.landmarks.map((p) => ({ ...p, x: 1 - p.x })) });
const blend = (a: Frame, b: Frame, t: number): Frame => ({
  ...a,
  landmarks: a.landmarks.map((p, i) => ({ x: p.x + (b.landmarks[i].x - p.x) * t, y: p.y + (b.landmarks[i].y - p.y) * t, z: p.z + (b.landmarks[i].z - p.z) * t })),
});

let clock = 0;
const seen = (frame: Frame, handedness = 'RIGHT') => ({
  timestampMs: (clock += 80),
  inferenceMs: 20,
  frame,
  handedness,
  luminance: { meanLuminance: 0.6 },
});
/** Appends observations to the DEV fixture tracker's queue. */
const feed = (page: Page, records: unknown[]) =>
  page.evaluate((r) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...r), records);
const holdStart = (from: Frame, handedness = 'RIGHT') => [seen(from, handedness), seen(from, handedness)];
const moveTo = (from: Frame, to: Frame, handedness = 'RIGHT') => [
  ...[1, 2, 3, 4, 5, 6].map((k) => seen(blend(from, to, k / 6), handedness)),
  seen(to, handedness),
  seen(to, handedness),
];
/** Holds `frame` a little over the Practice view's 400ms (the first sample after a mode switch only starts the clock). */
const hold = (frame: Frame) => Array.from({ length: 7 }, () => seen(frame));

/** Records every stroke on the guide canvas: its colour and whether it was dashed. */
async function recordStrokes(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __strokes: { color: string; dashed: boolean }[] };
    w.__strokes = [];
    const stroke: (this: CanvasRenderingContext2D, path?: Path2D) => void = CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, path?: Path2D) {
      w.__strokes.push({ color: String(this.strokeStyle), dashed: this.getLineDash().length > 0 });
      return path ? stroke.call(this, path) : stroke.call(this);
    };
  });
}
const strokes = (page: Page) => page.evaluate(() => (window as unknown as { __strokes: { color: string; dashed: boolean }[] }).__strokes);

async function openHello(page: Page) {
  await injectLandmarks(page, []);
  await recordStrokes(page);
  await page.goto('/?module=everyday-greetings&practice=hello');
  await button(page, 'Enable camera').click();
  await expect(page.getByRole('heading', { level: 3, name: 'Motion Verification' })).toBeVisible();
}

test.describe('motion practice (Hello) through the injected fixture tracker', () => {
  test('start pose, then the movement out to the side, then the end pose completes a prototype match', async ({ page }) => {
    await openHello(page);
    await expect(page.getByText(/the dashed arrow shows the movement to make/)).toBeVisible();
    await feed(page, holdStart(HELLO.start));
    await expect(phase(page, 'TRACKING_MOTION')).toBeVisible();
    await feed(page, moveTo(HELLO.start, HELLO.end));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(phase(page, 'COMPLETED')).toBeVisible();
    const drawn = await strokes(page);
    expect(drawn.some((s) => s.dashed)).toBe(true); // target hand and movement arrow
    expect(drawn.some((s) => !s.dashed)).toBe(true); // the live hand
    await expect(button(page, 'Switch to Self-Check Mode (No Camera)')).toBeVisible();
  });

  test('three movements the wrong way switch to Static Pose Fallback, which a held salute completes', async ({ page }) => {
    await openHello(page);
    const wrongWay = [...holdStart(HELLO.end), ...moveTo(HELLO.end, HELLO.start)];
    // The third try stops just after it fails: Hello's flat hand would otherwise already hold the static pose.
    await feed(page, [...wrongWay, ...wrongWay, ...wrongWay.slice(0, 5)]);
    await expect(page.getByRole('status')).toHaveText(THREE_STRIKES);
    await expect(page.getByRole('heading', { level: 3, name: 'Static Pose Fallback' })).toBeVisible();
    await feed(page, hold(HELLO.start));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('Use Static Pose Fallback works from the keyboard, and the held pose then completes', async ({ page }) => {
    await openHello(page);
    await tabTo(page, button(page, 'Use Static Pose Fallback'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText(MANUAL);
    await expect(page.getByText('Hold progress: 0%', { exact: true })).toBeVisible();
    await feed(page, hold(HELLO.start));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('a left-handed learner’s mirrored movement completes with Practice with left hand pressed', async ({ page }) => {
    await openHello(page);
    await button(page, 'Practice with left hand').click();
    const [from, to] = [mirror(HELLO.start), mirror(HELLO.end)];
    await feed(page, [...holdStart(from, 'LEFT'), ...moveTo(from, to, 'LEFT')]);
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('high contrast draws the movement arrow and the tracked hand in distinct colours', async ({ page }) => {
    await openHello(page);
    await button(page, 'High contrast').click();
    await feed(page, holdStart(HELLO.start));
    await expect(phase(page, 'TRACKING_MOTION')).toBeVisible();
    await expect
      .poll(async () => (await strokes(page)).map((s) => `${s.color}${s.dashed ? ' dashed' : ''}`))
      .toEqual(expect.arrayContaining(['#00ffff dashed', '#ffffff dashed'])); // cyan target + arrow, white dash-dot live hand
  });
});

test.describe('motion in lessons', () => {
  test('Try it on the Hello intro card runs the motion check, unscored', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await expect(page.getByRole('article', { name: 'HELLO' })).toBeVisible();
    await button(page, 'Try it').click();
    await button(page, 'Enable camera').click();
    await feed(page, [...holdStart(HELLO.start), ...moveTo(HELLO.start, HELLO.end)]);
    await expect(page.locator('#camera-status')).toHaveText('Matched — practice only, not scored (prototype target)');
    await expect(page.getByRole('status')).toHaveText(''); // the lesson score is untouched
    await expect(cont(page)).toBeVisible();
  });
});
