import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { createPracticeSessionService } from '../../../application/practice/practiceSessionService';
import type { RawLandmarkFrame } from '../../../domain/content/catalog.types';
import { I_HELD, J_TAKES, Z_TAKES } from '../../../domain/pose/letterMotionSamples.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../../ports/outbound/handTrackerPort';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';

// Seam 8 with the shipped catalog: the team's real webcam captures of J, Z and I, joined by straight-line movements
// through each held point, fed through PracticeSessionPort exactly as a camera would deliver them.
const catalog = createCatalogService(createJsonCatalogRepository());

const seen = (timestampMs: number, frame: RawLandmarkFrame): PracticeObservation => ({
  timestampMs,
  inferenceMs: 20,
  frame,
  handedness: 'RIGHT',
  luminance: { meanLuminance: 0.6 },
});
const blend = (a: RawLandmarkFrame, b: RawLandmarkFrame, t: number): RawLandmarkFrame => ({
  ...a,
  landmarks: a.landmarks.map((p, i) => ({
    x: p.x + (b.landmarks[i].x - p.x) * t,
    y: p.y + (b.landmarks[i].y - p.y) * t,
    z: p.z + (b.landmarks[i].z - p.z) * t,
  })),
});
/** Settle on the first point (400 ms), move through every later point in turn (`strokeMs` each, 80 ms samples), then hold the last. */
const traced = (points: readonly RawLandmarkFrame[], strokeMs = 480): PracticeObservation[] => {
  const steps = strokeMs / 80;
  const settle = [0, 80, 160, 240, 320, 400].map((t) => seen(t, points[0]));
  const moves = points.slice(1).flatMap((to, s) =>
    Array.from({ length: steps }, (_, k) => seen(480 + (s * steps + k) * 80, blend(points[s], to, (k + 1) / steps))),
  );
  const end = 480 + (points.length - 1) * steps * 80;
  return [...settle, ...moves, seen(end, points[points.length - 1]), seen(end + 80, points[points.length - 1])];
};
const heldStill = (frame: RawLandmarkFrame, ms = 3200) => Array.from({ length: ms / 80 }, (_, k) => seen(k * 80, frame));

async function practise(signId: string, observations: PracticeObservation[]) {
  const queue = [...observations];
  const tracker: HandTrackerPort = {
    start: async () => ({ width: 320, height: 240 }),
    sampleFrame: () => queue.shift() ?? null,
    dispose: () => undefined,
  };
  const practice = createPracticeSessionService(catalog, () => tracker);
  practice.open(signId);
  await practice.enableCamera();
  let snapshot = practice.sampleFrame(0);
  while (queue.length) snapshot = practice.sampleFrame(0);
  return { practice, snapshot, queue };
}

describe('J and Z scored by motion (shipped catalog, real webcam samples)', () => {
  it.each([1, 2, 3])('J take %i completes J by motion', async (take) => {
    const { snapshot } = await practise('alphabet-j', traced(J_TAKES[take - 1]));
    expect(snapshot).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
  });

  // Take 1's end was signed at the bottom edge of the camera view and does not match the Z end pose.
  it.each([2, 3])('Z take %i completes Z stroke by stroke through both corners', async (take) => {
    const { snapshot } = await practise('alphabet-z', traced(Z_TAKES[take - 1]));
    expect(snapshot).toMatchObject({ mode: 'MOTION', phase: 'COMPLETED', completed: true });
  });

  it.each([2, 3])('Z take %i dragged straight from start to end (no corners) does not complete Z', async (take) => {
    const z = Z_TAKES[take - 1];
    const { snapshot } = await practise('alphabet-z', traced([z[0], z[3]], 1440));
    expect(snapshot.completed).toBe(false);
  });

  it('a backwards J (from the end back to the start) does not complete J', async () => {
    const [start, end] = J_TAKES[0];
    const { snapshot } = await practise('alphabet-j', traced([end, start]));
    expect(snapshot.completed).toBe(false);
  });

  it('a J never completes Z, and a Z never completes J', async () => {
    for (const j of J_TAKES) expect((await practise('alphabet-z', traced(j))).snapshot.completed).toBe(false);
    for (const z of Z_TAKES) expect((await practise('alphabet-j', traced(z))).snapshot.completed).toBe(false);
  });

  it.each([1, 2])('an I held still (capture %i) never completes J and is never counted as a failed try', async (n) => {
    const { snapshot } = await practise('alphabet-j', heldStill(I_HELD[n - 1]));
    expect(snapshot).toMatchObject({ mode: 'MOTION', completed: false, failedMotionAttempts: 0 });
  });

  it("J's chosen Static Pose Fallback is the end of the J: a held I does not complete it, the held J end does", async () => {
    for (const i of I_HELD) {
      const { practice, queue } = await practise('alphabet-j', []);
      practice.useStaticFallback();
      queue.push(...heldStill(i, 800));
      let held = practice.sampleFrame(0);
      while (queue.length) held = practice.sampleFrame(0);
      expect(held).toMatchObject({ mode: 'STATIC_FALLBACK', completed: false });
    }
    const { practice, queue } = await practise('alphabet-j', []);
    practice.useStaticFallback();
    queue.push(...heldStill(J_TAKES[1][1], 800));
    let held = practice.sampleFrame(0);
    while (queue.length) held = practice.sampleFrame(0);
    expect(held).toMatchObject({ mode: 'STATIC_FALLBACK', fallbackReason: 'MANUAL_TOGGLE', completed: true });
  });
});
