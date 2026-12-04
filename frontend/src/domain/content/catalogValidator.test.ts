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

const selfCheck = (s: Json) => {
  s.scoringMode = 'SELF_CHECK_VIDEO';
  delete s.targetPose;
  s.referenceMedia = [
    {
      type: 'VIDEO',
      src: '/media/prototype/self-check-demo.webm',
      description: 'Synthetic demo',
      captions: { src: '/media/prototype/self-check-demo.en.vtt', language: 'en' },
    },
  ];
};

describe('validateFslCatalogSchema checks references and eligibility', () => {
  it('accepts a structurally reviewed record with real-looking evidence', () => {
    const c = withSign((s) => {
      s.creditSource = {
        title: 'Example signbank entry',
        verificationStatus: 'REVIEWED',
        url: 'https://example.org/fsl/a',
        reviewedBy: 'Example Reviewer',
        reviewedOn: '2026-02-28',
      };
    });
    expect(errorsOf(c)).toEqual([]);
  });

  it('accepts a captioned self-check video sign', () => {
    expect(errorsOf(withSign(selfCheck))).toEqual([]);
  });

  it('requires a target pose for static signs', () => {
    expect(errorsOf(withSign((s) => delete s.targetPose))).toEqual([
      { path: `${S}.targetPose`, code: 'MISSING_TARGET_POSE' },
    ]);
  });

  it('forbids a target pose on self-check signs', () => {
    const c = withSign((s) => {
      const pose = s.targetPose;
      selfCheck(s);
      s.targetPose = pose;
    });
    expect(errorsOf(c)).toEqual([{ path: `${S}.targetPose`, code: 'UNEXPECTED_TARGET_POSE' }]);
  });

  it('requires captions on every video and a video for self-check signs', () => {
    const uncaptioned = withSign((s) => {
      selfCheck(s);
      delete s.referenceMedia[0].captions;
    });
    expect(errorsOf(uncaptioned)).toEqual([
      { path: `${S}.referenceMedia[0].captions`, code: 'MISSING_CAPTIONS' },
      { path: `${S}.referenceMedia`, code: 'MISSING_CAPTIONS' },
    ]);
  });

  it('rejects empty media and unsafe media paths', () => {
    expect(errorsOf(withSign((s) => (s.referenceMedia = [])))).toEqual([
      { path: `${S}.referenceMedia`, code: 'REQUIRED' },
    ]);
    expect(errorsOf(withSign((s) => (s.referenceMedia[0].src = 'http://cdn.example/a.svg')))).toEqual([
      { path: `${S}.referenceMedia[0].src`, code: 'INVALID_VALUE' },
    ]);
  });

  it('rejects wrong point counts, nonfinite values, bad dimensions and handedness', () => {
    expect(errorsOf(withSign((s) => s.targetPose.frame.landmarks.pop()))).toEqual([
      { path: `${S}.targetPose.frame.landmarks`, code: 'INVALID_VALUE' },
    ]);
    expect(errorsOf(withSign((s) => (s.targetPose.frame.landmarks[3].z = NaN)))).toEqual([
      { path: `${S}.targetPose.frame.landmarks[3].z`, code: 'INVALID_VALUE' },
    ]);
    const badFrame = withSign((s) => {
      s.targetPose.handedness = 'BOTH';
      s.targetPose.frame.width = 0;
      s.targetPose.frame.height = 240.5;
    });
    expect(errorsOf(badFrame)).toEqual([
      { path: `${S}.targetPose.frame.width`, code: 'INVALID_VALUE' },
      { path: `${S}.targetPose.frame.height`, code: 'INVALID_VALUE' },
      { path: `${S}.targetPose.handedness`, code: 'INVALID_VALUE' },
    ]);
  });

  it('accepts negative depth, out-of-frame points and degenerate geometry for M1 to judge', () => {
    const c = withSign((s) => {
      s.targetPose.frame.landmarks = Array.from({ length: 21 }, () => ({ x: 1.2, y: -0.1, z: -0.4 }));
    });
    expect(errorsOf(c)).toEqual([]);
  });
});

const reviewedCredit = () => ({
  title: 'Example signbank entry',
  verificationStatus: 'REVIEWED',
  url: 'https://example.org/fsl/wave',
  reviewedBy: 'Example Reviewer',
  reviewedOn: '2026-03-01',
});
const validMotion = () => ({
  startPose: { handedness: 'RIGHT', frame: { width: 800, height: 800, landmarks: landmarks() } },
  endPose: { handedness: 'RIGHT', frame: { width: 800, height: 800, landmarks: landmarks() } },
  trackedPointIndex: 0,
  expectedDisplacement: { dx: 1, dy: 0, dz: 0 },
  minDisplacementPalmUnits: 0.35,
  directionToleranceCosine: 0.7,
  minDurationMs: 250,
  maxDurationMs: 1500,
});
const motionSign = (edit: (s: Json) => void = () => {}) =>
  withSign((s) => {
    s.scoringMode = 'MOTION_SEQUENCE';
    s.targetMotion = validMotion();
    edit(s);
  });
const M = `${S}.targetMotion`;

describe('validateFslCatalogSchema supports MOTION_SEQUENCE with a static fallback', () => {
  it('accepts a calibrated motion sign with its static anchor', () => {
    expect(errorsOf(motionSign())).toEqual([]);
    expect(errorsOf(motionSign((s) => (s.creditSource = reviewedCredit())))).toEqual([]);
  });

  it('lets prototype motion signs await calibration but not reviewed ones', () => {
    expect(errorsOf(motionSign((s) => (s.targetMotion = null)))).toEqual([]);
    expect(errorsOf(motionSign((s) => delete s.targetMotion))).toEqual([]);
    const reviewed = motionSign((s) => {
      s.creditSource = reviewedCredit();
      s.targetMotion = null;
    });
    expect(errorsOf(reviewed)).toEqual([{ path: M, code: 'MISSING_TARGET_MOTION' }]);
  });

  it('requires the static fallback target pose', () => {
    expect(errorsOf(motionSign((s) => delete s.targetPose))).toEqual([
      { path: `${S}.targetPose`, code: 'MISSING_TARGET_POSE' },
    ]);
  });

  it('forbids target motion on static and self-check signs', () => {
    expect(errorsOf(withSign((s) => (s.targetMotion = validMotion())))).toEqual([
      { path: M, code: 'UNEXPECTED_TARGET_MOTION' },
    ]);
    const selfCheckWithMotion = withSign((s) => {
      selfCheck(s);
      s.targetMotion = null;
    });
    expect(errorsOf(selfCheckWithMotion)).toEqual([{ path: M, code: 'UNEXPECTED_TARGET_MOTION' }]);
  });

  it('rejects invalid trajectory parameters with deterministic paths', () => {
    const c = motionSign((s) => {
      s.targetMotion.endPose.frame.landmarks.length = 20;
      s.targetMotion.trackedPointIndex = 21;
      s.targetMotion.expectedDisplacement = { dx: 0, dy: 0, dz: 0 };
      s.targetMotion.minDisplacementPalmUnits = 0;
      s.targetMotion.directionToleranceCosine = 1.5;
      s.targetMotion.minDurationMs = 2000;
    });
    expect(errorsOf(c)).toEqual([
      { path: `${M}.endPose.frame.landmarks`, code: 'INVALID_VALUE' },
      { path: `${M}.trackedPointIndex`, code: 'INVALID_VALUE' },
      { path: `${M}.expectedDisplacement`, code: 'INVALID_VALUE' },
      { path: `${M}.minDisplacementPalmUnits`, code: 'INVALID_VALUE' },
      { path: `${M}.directionToleranceCosine`, code: 'INVALID_VALUE' },
      { path: `${M}.maxDurationMs`, code: 'INVALID_VALUE' },
    ]);
    const fractionalIndex = motionSign((s) => {
      s.targetMotion.trackedPointIndex = 8.5;
      s.targetMotion.directionToleranceCosine = 0;
      s.targetMotion.expectedDisplacement.dz = Infinity;
    });
    expect(errorsOf(fractionalIndex)).toEqual([
      { path: `${M}.trackedPointIndex`, code: 'INVALID_VALUE' },
      { path: `${M}.expectedDisplacement`, code: 'INVALID_VALUE' },
      { path: `${M}.directionToleranceCosine`, code: 'INVALID_VALUE' },
    ]);
  });
});

describe('validateFslCatalogSchema checks a sign brought in toward the body', () => {
  it('accepts a shrink between 0 and 1', () => {
    expect(errorsOf(motionSign((s) => (s.targetMotion.towardBody = { shrinkTo: 0.7 })))).toEqual([]);
  });

  it('rejects a non-object, a shrink of 0 or 1, and together with to-and-fro', () => {
    const B = `${M}.towardBody`;
    expect(errorsOf(motionSign((s) => (s.targetMotion.towardBody = 0.7)))).toEqual([{ path: B, code: 'INVALID_TYPE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.towardBody = { shrinkTo: 1 })))).toEqual([{ path: B, code: 'INVALID_VALUE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.towardBody = { shrinkTo: 0 })))).toEqual([{ path: B, code: 'INVALID_VALUE' }]);
    const both = motionSign((s) => {
      s.targetMotion.towardBody = { shrinkTo: 0.7 };
      s.targetMotion.toAndFro = { pathPalmUnits: 1, pattern: 'CIRCLES' };
    });
    expect(errorsOf(both)).toContainEqual({ path: B, code: 'INVALID_VALUE' });
  });
});

describe('validateFslCatalogSchema checks a to-and-fro sign (a wave, circles)', () => {
  it('accepts a path and a pattern, and motion without them as before', () => {
    expect(errorsOf(motionSign((s) => (s.targetMotion.toAndFro = { pathPalmUnits: 1.5, pattern: 'SIDE_TO_SIDE' })))).toEqual([]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.toAndFro = { pathPalmUnits: 1.5, pattern: 'CIRCLES' })))).toEqual([]);
  });

  it('rejects a non-object, no path, an unknown pattern, and together with parts', () => {
    const T = `${M}.toAndFro`;
    expect(errorsOf(motionSign((s) => (s.targetMotion.toAndFro = 'WAVE')))).toEqual([{ path: T, code: 'INVALID_TYPE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.toAndFro = { pathPalmUnits: 0, pattern: 'CIRCLES' })))).toEqual([{ path: T, code: 'INVALID_VALUE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.toAndFro = { pathPalmUnits: 1, pattern: 'ZIGZAG' })))).toEqual([{ path: T, code: 'INVALID_VALUE' }]);
    const withParts = motionSign((s) => {
      s.targetMotion.toAndFro = { pathPalmUnits: 1, pattern: 'CIRCLES' };
      s.targetMotion.parts = ['GOOD', 'BYE'];
    });
    expect(errorsOf(withParts)).toEqual([{ path: T, code: 'INVALID_VALUE' }]);
  });
});

describe("validateFslCatalogSchema checks a compound sign's two parts", () => {
  it('accepts two part names, and motion without them as before', () => {
    expect(errorsOf(motionSign((s) => (s.targetMotion.parts = ['GOOD', 'MORNING'])))).toEqual([]);
    expect(errorsOf(motionSign())).toEqual([]);
  });

  it('rejects a non-list, a list that is not two names, an empty name, and parts together with strokes', () => {
    const P = `${M}.parts`;
    expect(errorsOf(motionSign((s) => (s.targetMotion.parts = 'GOOD MORNING')))).toEqual([{ path: P, code: 'INVALID_TYPE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.parts = ['GOOD'])))).toEqual([{ path: P, code: 'INVALID_VALUE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.parts = ['GOOD', ' '])))).toEqual([{ path: P, code: 'INVALID_VALUE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.parts = ['GOOD', 7])))).toEqual([{ path: P, code: 'INVALID_VALUE' }]);
    const withStrokes = motionSign((s) => {
      s.targetMotion.parts = ['GOOD', 'MORNING'];
      s.targetMotion.segments = [
        { expectedDisplacement: { dx: 1, dy: 0, dz: 0 }, minDisplacementPalmUnits: 0.3, directionToleranceCosine: 0.7 },
        { expectedDisplacement: { dx: 0, dy: 1, dz: 0 }, minDisplacementPalmUnits: 0.3, directionToleranceCosine: 0.7 },
      ];
    });
    expect(errorsOf(withStrokes)).toEqual([{ path: P, code: 'INVALID_VALUE' }]);
  });
});

describe('validateFslCatalogSchema checks alternate keyframe captures', () => {
  const take = () => ({ handedness: 'RIGHT', frame: { width: 800, height: 800, landmarks: landmarks() } });

  it('accepts other takes of the start and the end, and motion without them as before', () => {
    const withTakes = motionSign((s) => {
      s.targetMotion.alternateStartPoses = [take(), take()];
      s.targetMotion.alternateEndPoses = [take()];
    });
    expect(errorsOf(withTakes)).toEqual([]);
    expect(errorsOf(motionSign())).toEqual([]);
  });

  it('rejects an empty list or a non-list, and checks every take with deterministic paths', () => {
    expect(errorsOf(motionSign((s) => (s.targetMotion.alternateStartPoses = [])))).toEqual([{ path: `${M}.alternateStartPoses`, code: 'INVALID_VALUE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.alternateEndPoses = take())))).toEqual([{ path: `${M}.alternateEndPoses`, code: 'INVALID_TYPE' }]);
    const bad = motionSign((s) => {
      const broken = take() as Json;
      broken.handedness = 'BOTH';
      broken.frame.landmarks.length = 20;
      s.targetMotion.alternateEndPoses = [take(), broken, null];
    });
    expect(errorsOf(bad)).toEqual([
      { path: `${M}.alternateEndPoses[1].frame.landmarks`, code: 'INVALID_VALUE' },
      { path: `${M}.alternateEndPoses[1].handedness`, code: 'INVALID_VALUE' },
      { path: `${M}.alternateEndPoses[2]`, code: 'INVALID_TYPE' },
    ]);
  });
});

describe('validateFslCatalogSchema checks multi-stroke motion (segments)', () => {
  const segment = (dx: number, dy: number) => ({ expectedDisplacement: { dx, dy, dz: 0 }, minDisplacementPalmUnits: 0.35, directionToleranceCosine: 0.7 });
  const zStrokes = () => [segment(1, 0), segment(-1, 1), segment(1, 0)];

  it('accepts ordered strokes, and motion without them as before', () => {
    expect(errorsOf(motionSign((s) => (s.targetMotion.segments = zStrokes())))).toEqual([]);
    expect(errorsOf(motionSign())).toEqual([]);
  });

  it('needs at least two strokes in a list', () => {
    expect(errorsOf(motionSign((s) => (s.targetMotion.segments = [segment(1, 0)])))).toEqual([{ path: `${M}.segments`, code: 'INVALID_VALUE' }]);
    expect(errorsOf(motionSign((s) => (s.targetMotion.segments = 'Z')))).toEqual([{ path: `${M}.segments`, code: 'INVALID_TYPE' }]);
  });

  it('checks every stroke with deterministic paths', () => {
    const bad = motionSign((s) => {
      const strokes = zStrokes() as Json[];
      strokes[1].expectedDisplacement = { dx: 0, dy: 0, dz: 0 };
      strokes[1].minDisplacementPalmUnits = 0;
      strokes[2].directionToleranceCosine = 1.5;
      s.targetMotion.segments = [...strokes, null];
    });
    expect(errorsOf(bad)).toEqual([
      { path: `${M}.segments[1].expectedDisplacement`, code: 'INVALID_VALUE' },
      { path: `${M}.segments[1].minDisplacementPalmUnits`, code: 'INVALID_VALUE' },
      { path: `${M}.segments[2].directionToleranceCosine`, code: 'INVALID_VALUE' },
      { path: `${M}.segments[3]`, code: 'INVALID_TYPE' },
    ]);
  });
});

describe('validateFslCatalogSchema checks the other hand of a two-hand sign (otherHand)', () => {
  const otherHand = () => ({
    startPose: { handedness: 'LEFT', frame: { width: 800, height: 800, landmarks: landmarks() } },
    endPose: { handedness: 'LEFT', frame: { width: 800, height: 800, landmarks: landmarks() } },
    startOffset: { dx: 2, dy: 0 },
    endOffset: { dx: 3, dy: 0 },
    offsetTolerancePalmUnits: 0.5,
  });
  const O = `${S}.otherHand`;

  it('accepts a two-hand motion sign and a two-hand static sign', () => {
    expect(errorsOf(motionSign((s) => (s.otherHand = otherHand())))).toEqual([]);
    expect(errorsOf(withSign((s) => (s.otherHand = otherHand())))).toEqual([]);
  });

  it('the other hand must be the opposite hand of the main one', () => {
    expect(errorsOf(withSign((s) => (s.otherHand = { ...otherHand(), endPose: { ...otherHand().endPose, handedness: 'RIGHT' } })))).toEqual([
      { path: `${O}.endPose.handedness`, code: 'INVALID_VALUE' },
    ]);
  });

  it('rejects bad poses, places and tolerance', () => {
    const bad = { ...otherHand(), startPose: null, endOffset: { dx: Number.NaN, dy: 0 }, offsetTolerancePalmUnits: 0 };
    expect(errorsOf(withSign((s) => (s.otherHand = bad)))).toEqual([
      { path: `${O}.startPose`, code: 'INVALID_TYPE' },
      { path: `${O}.endOffset`, code: 'INVALID_VALUE' },
      { path: `${O}.offsetTolerancePalmUnits`, code: 'INVALID_VALUE' },
    ]);
    expect(errorsOf(withSign((s) => (s.otherHand = 'both')))).toEqual([{ path: O, code: 'INVALID_TYPE' }]);
  });

  it('a self-check video sign has no other hand to check', () => {
    expect(errorsOf(withSign((s) => (selfCheck(s), (s.otherHand = otherHand()))))).toEqual([{ path: O, code: 'UNEXPECTED_OTHER_HAND' }]);
  });
});
