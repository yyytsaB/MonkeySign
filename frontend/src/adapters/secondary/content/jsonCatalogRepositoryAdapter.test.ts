import { describe, expect, it } from 'vitest';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';
import { createCatalogService } from '../../../application/catalog/catalogService';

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
  const synthetic = (s: { creditSource: { url: string | null } }) => s.creditSource.url === null;

  it('uses a credited dataset capture for each letter A-M while they stay unreviewed prototypes', () => {
    const aToM = catalog.modules[0].signs;
    expect(aToM.map((s) => s.fslGloss)).toEqual('ABCDEFGHIJKLM'.split(''));
    const frames = new Set(aToM.map((s) => JSON.stringify(s.targetPose?.frame)));
    expect(frames.size).toBe(aToM.length); // each letter has its own pose, none shared
    for (const sign of aToM) {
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
    // J is a motion letter: only its handshape is checked for now, and the note says so.
    expect(aToM[9].fslUsageNote).toContain('the J motion is not checked');
  });

  it('shows every synthetic placeholder pose palm toward the camera', () => {
    // Real captures (e.g. sideways G, downward P) keep the signer's orientation for the reviewer to judge.
    const placeholders = catalog.modules.flatMap((m) => m.signs.filter(synthetic));
    const poses = placeholders.flatMap((s) => [s.targetPose, s.targetMotion?.startPose, s.targetMotion?.endPose]);
    const targets = poses.filter((p) => p !== undefined && p !== null);
    expect(targets.length).toBeGreaterThan(0);
    // Unmirrored camera image: a right palm facing the camera has its thumb tip (4)
    // to the image-right of the pinky tip (20); a left palm the opposite.
    const facingCamera = targets.filter(({ handedness, frame }) => {
      const thumbRightOfPinky = frame.landmarks[4].x > frame.landmarks[20].x;
      return handedness === 'RIGHT' ? thumbRightOfPinky : !thumbRightOfPinky;
    });
    expect(facingCamera).toHaveLength(targets.length);
  });
});
