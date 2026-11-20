import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { normalizeLandmarks, scorePoseSimilarity } from '../../../domain/pose/poseMath';
import { WEBCAM_LETTER_C, WEBCAM_LETTER_G } from './webcamSamples.testdata';

describe('JsonCatalogRepositoryAdapter through CatalogService', () => {
  it('loads the first prototype FSL entry', () => {
    const catalog = createCatalogService(createJsonCatalogRepository()).loadFslCatalog();
    const first = catalog.modules[0];
    const sign = first.signs[0];

    expect(first.slug).toBe('alphabet-a-m');
    expect(sign.id).toBe('alphabet-a');
    expect(sign.creditSource.verificationStatus).toBe('PROTOTYPE_SEED');
    expect(sign.creditSource.reviewedBy).toBeNull();
    expect(sign.creditSource.reviewedOn).toBeNull();
  });
});

describe('authored FSL seed inventory', () => {
  const catalog = createCatalogService(createJsonCatalogRepository()).loadFslCatalog();

  it('groups the approved inventory into four ordered modules', () => {
    expect(catalog.modules.map((m) => m.slug)).toEqual([
      'alphabet-a-m',
      'alphabet-n-z',
      'everyday-greetings',
      'common-phrases',
    ]);
    expect(catalog.modules.map((m) => m.signs.length)).toEqual([13, 13, 3, 7]);
    expect(catalog.modules.map((m) => m.signs.map((s) => s.id))).toEqual([
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'].map((l) => `alphabet-${l}`),
      ['n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z'].map((l) => `alphabet-${l}`),
      ['hello', 'good-morning', 'goodbye'],
      ['thank-you', 'sorry', 'yes', 'no', 'help', 'please', 'understand'],
    ]);
  });

  it('marks every initial record as a prototype seed', () => {
    const statuses = new Set(catalog.modules.flatMap((m) => m.signs.map((s) => s.creditSource.verificationStatus)));
    expect([...statuses]).toEqual(['PROTOTYPE_SEED']);
  });

  const KAGGLE = 'https://www.kaggle.com/datasets/japorton/fsl-dataset/data';
  const alphabet = catalog.modules.slice(0, 2).flatMap((m) => m.signs);

  it('uses a credited dataset capture for each letter A-Z while they stay unreviewed prototypes', () => {
    expect(alphabet.map((s) => s.fslGloss)).toEqual('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''));
    const frames = new Set(alphabet.map((s) => JSON.stringify(s.targetPose?.frame)));
    expect(frames.size).toBe(alphabet.length); // each letter has its own pose, none shared
    for (const sign of alphabet) {
      expect(sign.targetPose?.handedness).toBe('RIGHT');
      expect(sign.targetPose?.frame.landmarks).toHaveLength(21);
      expect(sign.creditSource).toEqual({
        title: expect.stringContaining(`FSL Alphabet dataset (CC0) / ${sign.fslGloss} /`),
        verificationStatus: 'PROTOTYPE_SEED',
        url: expect.stringContaining(KAGGLE),
        reviewedBy: null,
        reviewedOn: null,
      });
      expect(sign.fslUsageNote).toContain('pending FSL reviewer sign-off');
    }
    // J and Z are motion letters: only their handshapes are checked for now, and the notes say so.
    expect(alphabet[9].fslUsageNote).toContain('the J motion is not checked');
    expect(alphabet[25].fslUsageNote).toContain('the Z motion is not checked');
  });

  it('shows each letter with its unreviewed dataset photo, shipped with the app', () => {
    for (const sign of alphabet) {
      const src = `/media/prototype/alphabet/letter-${sign.fslGloss.toLowerCase()}.jpg`;
      expect(sign.referenceMedia).toEqual([
        {
          type: 'ILLUSTRATION',
          src,
          description: `Unreviewed reference photo of Letter ${sign.fslGloss} from a CC0 FSL alphabet dataset`,
        },
      ]);
      expect(existsSync(new URL(`../../../../public${src}`, import.meta.url))).toBe(true);
    }
  });

  it('never lets one letter target pass as another (e.g. M vs N, U vs V)', () => {
    const poses = alphabet.map((s) => normalizeLandmarks(s.targetPose!.frame, s.targetPose!.handedness));
    const confusable = poses.flatMap((live, i) =>
      poses.flatMap((reference, j) =>
        i !== j && scorePoseSimilarity(live, reference).passes ? [`${alphabet[i].fslGloss}->${alphabet[j].fslGloss}`] : [],
      ),
    );
    expect(confusable).toEqual([]);
  });

  it.each([
    ['C', WEBCAM_LETTER_C], // side-on
    ['G', WEBCAM_LETTER_G], // pointing sideways, foreshortened, different hand proportions
  ] as const)('matches a real webcam Letter %s to its own target and to no other letter', (gloss, frame) => {
    const live = normalizeLandmarks(frame, 'RIGHT');
    const passing = alphabet.filter((s) => scorePoseSimilarity(live, normalizeLandmarks(s.targetPose!.frame, s.targetPose!.handedness)).passes);
    expect(passing.map((s) => s.fslGloss)).toEqual([gloss]);
  });
});
