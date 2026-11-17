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

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const withSign = (edit: (sign: Json) => void) => {
  const c: Json = catalog();
  edit(c.modules[0].signs[0]);
  return c;
};
const errorsOf = (raw: unknown) => {
  const result = validateFslCatalogSchema(raw);
  return result.valid ? [] : result.errors;
};
const S = 'modules[0].signs[0]';

describe('validateFslCatalogSchema rejects malformed records', () => {
  it('reports a non-object root at $', () => {
    expect(errorsOf(null)).toEqual([{ path: '$', code: 'INVALID_TYPE' }]);
  });

  it('rejects unsupported schema versions', () => {
    expect(errorsOf({ ...catalog(), schemaVersion: 2 })).toEqual([{ path: 'schemaVersion', code: 'INVALID_VALUE' }]);
  });

  it('rejects duplicate module slugs at the later module', () => {
    const c: Json = catalog();
    c.modules.push({ ...c.modules[0], signs: [staticSign('alphabet-b')] });
    expect(errorsOf(c)).toEqual([{ path: 'modules[1].slug', code: 'DUPLICATE_SLUG' }]);
  });

  it('rejects duplicate sign ids and slugs across modules', () => {
    const c: Json = catalog();
    const copy = { ...staticSign(), slug: 'alphabet-a' };
    c.modules.push({ slug: 'other', titleFilipino: 'Iba', titleEnglish: 'Other', notes: [], signs: [copy] });
    expect(errorsOf(c)).toEqual([
      { path: 'modules[1].signs[0].id', code: 'DUPLICATE_ID' },
      { path: 'modules[1].signs[0].slug', code: 'DUPLICATE_SLUG' },
    ]);
  });

  it('rejects blank bilingual meanings and non-kebab slugs', () => {
    const c = withSign((s) => {
      s.slug = 'Alphabet A';
      s.filipinoMeaning = '  ';
      delete s.englishMeaning;
    });
    expect(errorsOf(c)).toEqual([
      { path: `${S}.slug`, code: 'INVALID_VALUE' },
      { path: `${S}.filipinoMeaning`, code: 'REQUIRED' },
      { path: `${S}.englishMeaning`, code: 'REQUIRED' },
    ]);
  });

  it('refuses a prototype relabelled REVIEWED without real evidence', () => {
    const c = withSign((s) => {
      s.creditSource.verificationStatus = 'REVIEWED';
    });
    expect(errorsOf(c)).toEqual([
      { path: `${S}.creditSource.url`, code: 'REQUIRED' },
      { path: `${S}.creditSource.reviewedBy`, code: 'REQUIRED' },
      { path: `${S}.creditSource.reviewedOn`, code: 'REQUIRED' },
    ]);
  });

  it('rejects non-https urls, impossible dates, and unknown statuses', () => {
    const reviewed = withSign((s) => {
      s.creditSource = {
        title: 'Signbank entry',
        verificationStatus: 'REVIEWED',
        url: 'http://example.org/sign/a',
        reviewedBy: 'Reviewer Name',
        reviewedOn: '2026-02-30',
      };
    });
    expect(errorsOf(reviewed)).toEqual([
      { path: `${S}.creditSource.url`, code: 'INVALID_VALUE' },
      { path: `${S}.creditSource.reviewedOn`, code: 'INVALID_VALUE' },
    ]);
    const unknown = withSign((s) => {
      s.creditSource.verificationStatus = 'APPROVED';
    });
    expect(errorsOf(unknown)).toEqual([{ path: `${S}.creditSource.verificationStatus`, code: 'INVALID_VALUE' }]);
  });

  it('ignores unknown fields instead of interpreting them', () => {
    expect(errorsOf(withSign((s) => (s.isVerifiedFsl = true)))).toEqual([]);
  });
});
