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
});
