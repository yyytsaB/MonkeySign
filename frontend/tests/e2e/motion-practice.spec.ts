import { expect, test, type Page, enableCamera } from './support/fixtures';
import { GOOD_MORNING_TAKES } from '../../src/domain/pose/goodMorningSamples.testdata';
import { GREETING_SAMPLES } from '../../src/domain/pose/greetingSamples.testdata';
import { TEAM_SAMPLES, teamFrame } from '../../src/domain/pose/teamSignSamples.testdata';
import { tabTo } from './support/keyboard';
import { answer, askedSign, cont, finishLesson, kindOf, LESSON_DONE, prompt, solve, start, status } from './support/lessonSteps';
import type { RawLandmarkFrame as Frame } from '../../src/domain/content/catalog.types';
import { injectLandmarks } from './support/practiceFixtures';

// Motion practice journeys (Seam 7) with the DEV fixture tracker, using a team developer's real webcam start/end
// captures of Hello (numbers only) joined by a straight-line movement, 80ms apart.
const HELLO = GREETING_SAMPLES.hello[0];
const GOOD_MORNING = GOOD_MORNING_TAKES[0];
const PROTOTYPE_MATCH = 'Prototype match complete — not a verified FSL result';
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
/** Rest in the start pose for 400ms: a try starts only once the hand has settled (getting into position never counts). */
const holdStart = (from: Frame, handedness = 'RIGHT') => Array.from({ length: 6 }, () => seen(from, handedness));
const moveTo = (from: Frame, to: Frame, handedness = 'RIGHT') => [
  ...[1, 2, 3, 4, 5, 6].map((k) => seen(blend(from, to, k / 6), handedness)),
  seen(to, handedness),
  seen(to, handedness),
];
/** Holds `frame` a little over the Practice view's 400ms (the first sample after a mode switch only starts the clock). */
const hold = (frame: Frame) => Array.from({ length: 7 }, () => seen(frame));
/** Holds `frame` for `ms` (80 ms samples): a compound sign's part. */
const heldFor = (frame: Frame, ms: number) => Array.from({ length: Math.ceil(ms / 80) + 1 }, () => seen(frame));
/** No hand in view for `ms`. */
const noHand = (ms: number) =>
  Array.from({ length: ms / 80 }, () => ({ timestampMs: (clock += 80), inferenceMs: 20, frame: null, handedness: null, luminance: { meanLuminance: 0.6 } }));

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
  await enableCamera(page);
  await expect(page.getByRole('heading', { level: 3, name: 'Motion Verification' })).toBeVisible();
}

test.describe('a compound sign (Good morning) through the injected fixture tracker', () => {
  test('GOOD, then MORNING, each held: GOOD stays done while the hand drops; the hold bar fills for each part', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto('/?module=everyday-greetings&practice=good-morning');
    await enableCamera(page);
    await expect(page.getByText('Sign GOOD and hold it still.', { exact: true })).toBeVisible(); // the first part first
    await feed(page, heldFor(GOOD_MORNING.start, 160));
    await expect(page.getByText(/^Hold progress: [1-9]\d?%$/)).toBeVisible(); // GOOD's hold, part-way
    await feed(page, heldFor(GOOD_MORNING.start, 400));
    await expect(page.getByText('GOOD done. Now sign MORNING and hold it still.', { exact: true })).toBeVisible();
    await expect(page.getByText('Ready — now make the movement.', { exact: true })).toHaveCount(0);
    await feed(page, noHand(1520)); // the hand drops on its way: GOOD stays done
    await page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);
    await expect(page.getByText('GOOD done. Now sign MORNING and hold it still.', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Failed movement tries/)).toHaveCount(0);
    await feed(page, heldFor(GOOD_MORNING.end, 400));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });
});

test.describe('motion practice (Hello) through the injected fixture tracker', () => {
  test('start pose, then the movement out to the side, then the end pose completes a prototype match', async ({ page }) => {
    await openHello(page);
    await expect(page.getByText(/the dashed arrow shows the movement to make/)).toBeVisible();
    await feed(page, holdStart(HELLO.start));
    await expect(phase(page, 'TRACKING_MOTION')).toBeVisible();
    await expect(page.getByText('Ready — now make the movement.', { exact: true })).toBeVisible(); // settled
    await feed(page, moveTo(HELLO.start, HELLO.end));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(phase(page, 'COMPLETED')).toBeVisible();
    await expect(page.getByText('Ready — now make the movement.', { exact: true })).toHaveCount(0);
    const drawn = await strokes(page);
    expect(drawn.some((s) => s.dashed)).toBe(true); // target hand and movement arrow
    expect(drawn.some((s) => !s.dashed)).toBe(true); // the live hand
    await expect(button(page, 'Switch to Self-Check Mode (No Camera)')).toBeVisible();
  });

  test('holding the start pose still for 3 s is never a failed try; moving then completes', async ({ page }) => {
    await openHello(page);
    await feed(page, Array.from({ length: 38 }, () => seen(HELLO.start)));
    await expect(phase(page, 'TRACKING_MOTION')).toBeVisible();
    await page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);
    await expect(page.getByText(/^Failed movement tries/)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 3, name: 'Motion Verification' })).toBeVisible();
    await feed(page, moveTo(HELLO.start, HELLO.end));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('raising the hand into the start pose is never a failed try (it has not settled yet)', async ({ page }) => {
    await openHello(page);
    const lower = (dy: number): Frame => ({ ...HELLO.start, landmarks: HELLO.start.landmarks.map((p) => ({ ...p, y: p.y + dy })) });
    await feed(page, [...[0.24, 0.18, 0.12, 0.06].map((dy) => seen(lower(dy))), ...holdStart(HELLO.start)]);
    await page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);
    await expect(page.getByText(/^Failed movement tries/)).toHaveCount(0);
    await feed(page, moveTo(HELLO.start, HELLO.end));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('wrong-way tries are counted beside the heading with a hint; the fallback is only the learner’s choice', async ({ page }) => {
    await openHello(page);
    const wrongWay = [...holdStart(HELLO.end), ...moveTo(HELLO.end, HELLO.start)];
    await feed(page, [...wrongWay, ...wrongWay, ...wrongWay.slice(0, 9)]);
    await expect(page.getByText(/^Failed movement tries: [3-9]\. Having trouble with the movement\? Use Static Pose Fallback\.$/)).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Motion Verification' })).toBeVisible(); // never switched for you
    await button(page, 'Use Static Pose Fallback').click();
    await expect(page.getByText('Static Pose Fallback: hold the target pose still — no movement needed.', { exact: true })).toBeVisible();
    await feed(page, hold(HELLO.start));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('Back to the motion check undoes the fallback choice', async ({ page }) => {
    await openHello(page);
    await button(page, 'Use Static Pose Fallback').click();
    await expect(page.getByRole('heading', { level: 3, name: 'Static Pose Fallback' })).toBeVisible();
    await button(page, 'Back to the motion check').click();
    await expect(page.getByRole('heading', { level: 3, name: 'Motion Verification' })).toBeVisible();
    await feed(page, [...holdStart(HELLO.start), ...moveTo(HELLO.start, HELLO.end)]);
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
    await enableCamera(page);
    await feed(page, holdStart(HELLO.start));
    await expect(page.getByText('Ready — now make the movement.', { exact: true })).toBeVisible();
    await expect(page.getByText('Copy the sign from the reference, movement included. Practice only — not scored.', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Hold progress/)).toHaveCount(0);
    await expect(button(page, 'Use Static Pose Fallback')).toBeVisible();
    await feed(page, moveTo(HELLO.start, HELLO.end));
    await expect(page.locator('#camera-status')).toHaveText('Matched — practice only, not scored (prototype target)');
    await expect(page.getByRole('status')).toHaveText(''); // the lesson score is untouched
    await expect(cont(page)).toBeVisible();
  });

  test('on a slow device the lesson camera keeps the motion check and suggests Static Pose Fallback', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await button(page, 'Try it').click();
    await enableCamera(page);
    await feed(page, Array.from({ length: 10 }, () => ({ ...seen(HELLO.start), inferenceMs: 101 })));
    await expect(page.getByText('This device is processing slowly. If the movement is hard to complete, use Static Pose Fallback.', { exact: true })).toBeVisible();
    await expect(button(page, 'Use Static Pose Fallback')).toBeVisible();
  });

  test('the lesson camera shows failed movement tries as they happen', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    await button(page, 'Try it').click();
    await enableCamera(page);
    await feed(page, [...holdStart(HELLO.end), ...moveTo(HELLO.end, HELLO.start).slice(0, 3)]);
    await expect(page.getByText(/^Failed movement tries: 1\./)).toBeVisible();
  });

  test('scenarios answered by Hello, Good morning or Goodbye are signed to the camera (every greeting is a camera sign since Dec 4)', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto('/?module=everyday-greetings');
    await start(page, 1).click();
    let cardOnly = 0;
    let signed = 0;
    while (!/ complete — /.test((await status(page).textContent()) ?? '')) {
      if ((await prompt(page).count()) === 0) {
        await cont(page).click(); // an introduction
        continue;
      }
      if ((await kindOf(page)) === 'SITUATION') {
        const asked = (await askedSign(page)).id;
        if (asked === 'hello' || asked === 'good-morning' || asked === 'goodbye') {
          await button(page, 'Or sign it to the camera').click();
          if (signed === 0) await enableCamera(page);
          if (asked === 'hello') await feed(page, [...holdStart(HELLO.start), ...moveTo(HELLO.start, HELLO.end)]);
          else if (asked === 'goodbye') await feed(page, TEAM_SAMPLES.goodbye.map(({ l }) => seen(teamFrame(l)))); // at rest, then the wave
          else {
            // A compound sign: GOOD held (a lesson holds 1.2 s), then MORNING held.
            await feed(page, heldFor(GOOD_MORNING.start, 1200));
            await expect(page.locator('#camera-status')).toHaveText('GOOD done. Now sign MORNING and hold it still.');
            await feed(page, heldFor(GOOD_MORNING.end, 1200));
          }
          await expect(status(page)).toHaveText('Correct');
          await expect(button(page, 'Or sign it to the camera')).toHaveCount(0);
          signed += 1;
          await cont(page).click();
          continue;
        }
        cardOnly += 1;
      }
      await solve(page);
    }
    expect({ signed, cardOnly }).toEqual({ signed: 3, cardOnly: 0 });
    await expect(status(page)).toHaveText(LESSON_DONE(1, 7, 7, '; 3 signed to the camera'));
  });

  test('a module quiz scenario answered by Hello can be signed to the camera', async ({ page }) => {
    await injectLandmarks(page, []);
    await page.goto('/?module=everyday-greetings');
    await finishLesson(page, 1);
    await button(page, 'Start Module quiz').click();
    let signed = false;
    // The question types are drawn at random: retry the quiz until Hello is asked as a scenario.
    for (let attempt = 0; attempt < 12 && !signed; attempt++) {
      while (!(await page.getByRole('heading', { level: 3, name: 'Quiz result' }).isVisible())) {
        await expect(prompt(page)).toBeVisible();
        const isHelloScenario = (await kindOf(page)) === 'SITUATION' && (await askedSign(page)).id === 'hello';
        if (isHelloScenario && !signed) {
          await button(page, 'Or sign it to the camera').click();
          await expect(page.getByRole('heading', { name: 'Camera check', exact: true })).toBeVisible(); // the camera panel has rendered
          if ((await button(page, 'Enable camera').count()) > 0) await enableCamera(page);
          await feed(page, [...holdStart(HELLO.start), ...moveTo(HELLO.start, HELLO.end)]);
          await expect(status(page)).toHaveText('Correct');
          signed = true;
        } else {
          // Every greeting is a camera sign since Dec 4: each scenario offers the camera.
          if ((await kindOf(page)) === 'SITUATION') await expect(button(page, 'Or sign it to the camera')).toHaveCount(1);
          await answer(page, true);
        }
        await cont(page).click();
      }
      if (!signed) await button(page, 'Retry quiz').click();
    }
    expect(signed).toBe(true);
    await expect(status(page)).toHaveText(/^3 of 3 correct/);
  });
});
