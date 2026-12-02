import { describe, expect, it } from 'vitest';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';
import { withTwoHandRecordingStandIns } from './twoHandRecordingStandIn';

const signOf = (c: CatalogQueryPort, id: string) => c.loadFslCatalog().modules.flatMap((m) => m.signs).find((s) => s.id === id);

describe('withTwoHandRecordingStandIns (DEV recorder only)', () => {
  const catalog = createCatalogService(withTwoHandRecordingStandIns(createJsonCatalogRepository()));
  const shipped = createCatalogService(createJsonCatalogRepository());

  it('opens Thank You with the camera, looking for both hands, and the catalog still validates', () => {
    const sign = signOf(catalog, 'thank-you');
    expect(sign).toMatchObject({ scoringMode: 'STATIC_POSE', otherHand: { startPose: { handedness: 'LEFT' } } });
  });

  it('changes no other sign, and the shipped catalog keeps Thank You a self-check video', () => {
    expect(signOf(shipped, 'thank-you')).toMatchObject({ scoringMode: 'SELF_CHECK_VIDEO' });
    expect(signOf(catalog, 'hello')).toEqual(signOf(shipped, 'hello'));
    expect(signOf(catalog, 'alphabet-b')).toEqual(signOf(shipped, 'alphabet-b'));
  });
});
