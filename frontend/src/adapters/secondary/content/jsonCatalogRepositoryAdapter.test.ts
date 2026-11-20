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

  it('uses the credited dataset capture for Letter A while it stays an unreviewed prototype', () => {
    const [a, b] = catalog.modules[0].signs;
    expect(a.targetPose?.frame).not.toEqual(b.targetPose?.frame); // no longer the shared synthetic pose
    expect(a.targetPose).toMatchObject({ handedness: 'RIGHT', frame: { width: 224, height: 224 } });
    expect(a.creditSource).toEqual({
      title: expect.stringContaining('FSL Alphabet dataset (CC0)'),
      verificationStatus: 'PROTOTYPE_SEED',
      url: 'https://www.kaggle.com/datasets/japorton/fsl-dataset/data',
      reviewedBy: null,
      reviewedOn: null,
    });
    expect(a.fslUsageNote).toContain('pending FSL reviewer sign-off');
  });

  it('shows every target pose palm toward the camera, as fingerspelling faces the viewer', () => {
    const poses = catalog.modules.flatMap((m) =>
      m.signs.flatMap((s) => [s.targetPose, s.targetMotion?.startPose, s.targetMotion?.endPose]),
    );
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
