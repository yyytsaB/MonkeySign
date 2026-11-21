import { describe, expect, it, vi } from 'vitest';
import { FIXTURE_P, mapFrame } from '../../domain/pose/poseFixtures.testdata';
import type { HandTrackerPort, PracticeObservation } from '../../ports/outbound/handTrackerPort';
import { createCatalogService } from '../catalog/catalogService';
import { createPracticeSessionService } from './practiceSessionService';

// The real scorer never throws on a READY frame, so this seam forces one to prove the loop survives it.
vi.mock('../../domain/pose/poseMath', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../domain/pose/poseMath')>()),
  scorePoseSimilarity: () => {
    throw new RangeError('SIMULATED_SCORING_FAILURE');
  },
}));

// SYNTHETIC_TEST_ONLY: fixture P framed in the middle of the image (READY).
const frame = mapFrame(FIXTURE_P, (p) => ({ x: 0.5 + (p.x - 0.5) * 0.6, y: 0.5 + (p.y - 0.5) * 0.6, z: 0 }));
const catalog = createCatalogService({
  readRawCatalog: () => ({
    schemaVersion: 1,
    modules: [
      {
        slug: 'demo',
        titleFilipino: 'Demo',
        titleEnglish: 'Demo',
        notes: [],
        signs: [
          {
            id: 'static-a',
            slug: 'static-a',
            category: 'ALPHABET',
            fslGloss: 'A',
            filipinoMeaning: 'Filipino A',
            englishMeaning: 'English A',
            fslUsageNote: 'Synthetic.',
            creditSource: { title: 'Synthetic', verificationStatus: 'PROTOTYPE_SEED', url: null, reviewedBy: null, reviewedOn: null },
            referenceMedia: [
              { type: 'VIDEO', src: '/media/demo.webm', description: 'Synthetic demo', captions: { src: '/media/demo.vtt', language: 'en' } },
            ],
            scoringMode: 'STATIC_POSE',
            targetPose: { handedness: 'RIGHT', frame },
          },
        ],
      },
    ],
  }),
});

describe('PracticeSessionPort — a scoring error', () => {
  it('counts as no usable sample instead of escaping the camera loop', async () => {
    const queue: PracticeObservation[] = [0, 80].map((timestampMs) => ({
      timestampMs,
      inferenceMs: 20,
      frame,
      handedness: 'RIGHT',
      luminance: { meanLuminance: 0.6 },
    }));
    const tracker: HandTrackerPort = { start: async () => ({ width: 800, height: 800 }), sampleFrame: () => queue.shift() ?? null, dispose: () => {} };
    const practice = createPracticeSessionService(catalog, () => tracker);
    practice.open('static-a');
    await practice.enableCamera();
    expect(() => practice.sampleFrame(0)).not.toThrow();
    expect(practice.sampleFrame(0)).toMatchObject({ camera: 'RUNNING', phase: 'IDLE', completed: false, holdProgress: 0 });
  });
});
