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
