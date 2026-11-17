import { describe, expect, it } from 'vitest';
import { validateFslCatalogSchema } from './catalogValidator';

// SYNTHETIC_TEST_ONLY: hand-authored shapes, not FSL teaching references.
const landmarks = () => Array.from({ length: 21 }, (_, i) => ({ x: 0.5, y: 0.2 + i * 0.03, z: 0 }));

const staticSign = (id = 'alphabet-a') => ({
  id,
  slug: id,
  category: 'ALPHABET',
  fslGloss: 'A',
  filipinoMeaning: 'Titik A',
  englishMeaning: 'Letter A',
  fslUsageNote: 'Synthetic demonstration — not an FSL teaching reference.',
  creditSource: {
    title: 'Synthetic test fixture',
    verificationStatus: 'PROTOTYPE_SEED',
    url: null,
    reviewedBy: null,
    reviewedOn: null,
  },
  scoringMode: 'STATIC_POSE',
  targetPose: { handedness: 'RIGHT', frame: { width: 800, height: 800, landmarks: landmarks() } },
  referenceMedia: [{ type: 'ILLUSTRATION', src: '/media/prototype/static-hand.svg', description: 'Synthetic demo' }],
});

const catalog = () => ({
  schemaVersion: 1,
  modules: [
    { slug: 'alphabet-a-m', titleFilipino: 'Alpabeto', titleEnglish: 'Alphabet', notes: [], signs: [staticSign()] },
  ],
});

describe('validateFslCatalogSchema', () => {
  it('accepts a minimal prototype catalog', () => {
    expect(validateFslCatalogSchema(catalog())).toEqual({ valid: true, errors: [] });
  });
});
