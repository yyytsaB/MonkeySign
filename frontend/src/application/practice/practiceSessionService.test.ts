import { describe, expect, it } from 'vitest';
import { createCatalogService } from '../catalog/catalogService';
import { createPracticeSessionService } from './practiceSessionService';

// SYNTHETIC_TEST_ONLY: one static and one self-check sign behind an in-memory repository.
const frame = { width: 800, height: 800, landmarks: Array.from({ length: 21 }, (_, i) => ({ x: 0.5, y: 0.2 + i * 0.03, z: 0 })) };
const base = (id: string) => ({
  id,
  slug: id,
  category: 'ALPHABET',
  fslGloss: id.toUpperCase(),
  filipinoMeaning: `Filipino ${id}`,
  englishMeaning: `English ${id}`,
  fslUsageNote: 'Synthetic.',
  creditSource: { title: 'Synthetic', verificationStatus: 'PROTOTYPE_SEED', url: null, reviewedBy: null, reviewedOn: null },
  referenceMedia: [
    { type: 'VIDEO', src: '/media/demo.webm', description: 'Synthetic demo', captions: { src: '/media/demo.vtt', language: 'en' } },
  ],
});
const catalog = () =>
  createCatalogService({
    readRawCatalog: () => ({
      schemaVersion: 1,
      modules: [
        {
          slug: 'demo',
          titleFilipino: 'Demo',
          titleEnglish: 'Demo',
          notes: [],
          signs: [
            { ...base('static-a'), scoringMode: 'STATIC_POSE', targetPose: { handedness: 'RIGHT', frame } },
            { ...base('wave'), scoringMode: 'SELF_CHECK_VIDEO' },
          ],
        },
      ],
    }),
  });

describe('PracticeSessionPort — opening and camera-free self-check', () => {
  it('opens a static sign at the privacy notice in static mode', () => {
    expect(createPracticeSessionService(catalog()).open('static-a')).toEqual({
      signId: 'static-a',
      mode: 'STATIC_FALLBACK',
      fallbackReason: 'NONE',
      camera: 'NOTICE',
      cameraEligible: true,
      selfRating: null,
      completed: false,
    });
  });

  it('enters self-check directly for SELF_CHECK_VIDEO signs and never offers the camera', () => {
    expect(createPracticeSessionService(catalog()).open('wave')).toMatchObject({
      mode: 'SELF_CHECK',
      camera: 'STOPPED',
      cameraEligible: false,
    });
  });

  it('reports unknown signs as unavailable', () => {
    expect(createPracticeSessionService(catalog()).open('missing')).toBeUndefined();
  });

  it('completes a self-reported attempt after switching to self-check', () => {
    const practice = createPracticeSessionService(catalog());
    practice.open('static-a');
    expect(practice.switchToSelfCheck()).toMatchObject({ mode: 'SELF_CHECK', camera: 'STOPPED', completed: false });
    expect(practice.rateSelfCheck('NEEDS_PRACTICE')).toMatchObject({ selfRating: 'NEEDS_PRACTICE', completed: true });
  });

  it('retries as a fresh self-check attempt', () => {
    const practice = createPracticeSessionService(catalog());
    practice.open('wave');
    practice.rateSelfCheck('PRACTICED');
    expect(practice.retry()).toMatchObject({ mode: 'SELF_CHECK', selfRating: null, completed: false });
  });

  it('refuses to self-rate outside self-check mode', () => {
    const practice = createPracticeSessionService(catalog());
    practice.open('static-a');
    expect(() => practice.rateSelfCheck('PRACTICED')).toThrow('NOT_IN_SELF_CHECK');
  });
});
