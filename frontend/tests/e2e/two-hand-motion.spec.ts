import { expect, test, type Page, enableCamera } from './support/fixtures';
import type { RawLandmarkFrame as Frame } from '../../src/domain/content/catalog.types';
import { THANK_YOU_ENDS, THANK_YOU_STARTS, type TwoHandTake } from '../../src/domain/pose/thankYouSamples.testdata';
import { injectLandmarks } from './support/practiceFixtures';

// Thank You practised with both hands (Seam 7) with the DEV fixture tracker, using the team's real two-hand webcam
// captures (numbers only): a held start and a held end joined by a straight-line movement, 80ms apart.
const PROTOTYPE_MATCH = 'Match complete — a practice check, not a test of fluency';
const NOTICE = 'This sign uses both hands. Tracking two hands takes more work, so the camera check may lag on some devices.';
const [START, END] = [THANK_YOU_STARTS[1], THANK_YOU_ENDS[1]];

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const phase = (page: Page, name: string) => page.getByText(`Phase: ${name}`, { exact: true });
const mirror = (f: Frame): Frame => ({ ...f, landmarks: f.landmarks.map((p) => ({ ...p, x: 1 - p.x })) });
const blend = (a: Frame, b: Frame, t: number): Frame => ({
  ...a,
  landmarks: a.landmarks.map((p, i) => ({ x: p.x + (b.landmarks[i].x - p.x) * t, y: p.y + (b.landmarks[i].y - p.y) * t, z: p.z + (b.landmarks[i].z - p.z) * t })),
});

let clock = 0;
type Hand = [Frame, 'LEFT' | 'RIGHT'];
/** One two-hand tracker observation: every hand (the other one first), the first as `frame`. */
const seen = (...hands: Hand[]) => ({
  timestampMs: (clock += 80),
  inferenceMs: 20,
  frame: hands[0][0],
  handedness: hands[0][1],
  luminance: { meanLuminance: 0.6 },
  hands: hands.map(([frame, handedness]) => ({ frame, handedness })),
});
const both = (take: TwoHandTake, left = false): Hand[] =>
  left ? [[mirror(take.other), 'RIGHT'], [mirror(take.main), 'LEFT']] : [[take.other, 'LEFT'], [take.main, 'RIGHT']];
const mix = (a: TwoHandTake, b: TwoHandTake, t: number): TwoHandTake => ({ main: blend(a.main, b.main, t), other: blend(a.other, b.other, t) });
/** Settle on the start (480 ms), then move to the end (480 ms) and hold it briefly. */
const signing = (left = false) => [
  ...Array.from({ length: 6 }, () => seen(...both(START, left))),
  ...Array.from({ length: 6 }, (_, k) => seen(...both(mix(START, END, (k + 1) / 6), left))),
  ...Array.from({ length: 2 }, () => seen(...both(END, left))),
];
const feed = (page: Page, records: unknown[]) =>
  page.evaluate((r) => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.push(...r), records);
const drained = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { __HANDSON_TEST_LANDMARKS__: unknown[] }).__HANDSON_TEST_LANDMARKS__.length === 0);

async function openThankYou(page: Page) {
  await injectLandmarks(page, []);
  await page.goto('/?module=common-phrases&practice=thank-you');
  await enableCamera(page);
  await expect(page.getByRole('heading', { level: 3, name: 'Motion Verification' })).toBeVisible();
  await expect(page.getByText(NOTICE, { exact: true })).toBeVisible();
}

test.describe('Thank You with both hands (Practice)', () => {
  test('both hands over the mouth, then apart beside the face, complete a prototype match', async ({ page }) => {
    await openThankYou(page);
    await feed(page, signing());
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
    await expect(phase(page, 'COMPLETED')).toBeVisible();
  });

  test('one hand alone never completes, is never a failed try, and asks for both hands', async ({ page }) => {
    await openThankYou(page);
    await feed(page, signing().map((o) => ({ ...o, frame: o.hands[1].frame, handedness: 'RIGHT', hands: [o.hands[1]] })));
    await drained(page);
    await expect(page.getByText('Show both hands to the camera.', { exact: true })).toBeVisible();
    await expect(phase(page, 'COMPLETED')).toHaveCount(0);
    await expect(page.getByText(/^Failed movement tries/)).toHaveCount(0);
  });

  test('a left-handed learner’s mirrored signing completes with Practice with left hand pressed', async ({ page }) => {
    await openThankYou(page);
    await button(page, 'Practice with left hand').click();
    await feed(page, signing(true));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });

  test('the chosen held-pose fallback needs both hands in the end pose, apart', async ({ page }) => {
    await openThankYou(page);
    await button(page, 'Use Static Pose Fallback').click();
    await feed(page, Array.from({ length: 10 }, () => seen(...both(START))));
    await drained(page);
    await expect(page.getByRole('status')).not.toHaveText(PROTOTYPE_MATCH);
    await feed(page, Array.from({ length: 10 }, () => seen(...both(END))));
    await expect(page.getByRole('status')).toHaveText(PROTOTYPE_MATCH);
  });
});
