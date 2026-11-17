import { describe, expect, it } from 'vitest';
import type { CatalogRepositoryPort } from '../../ports/outbound/catalogRepositoryPort';
import { createCatalogService } from './catalogService';

// SYNTHETIC_TEST_ONLY: in-memory repository double; never imports fsl.json.
const selfCheckSign = (id: string) => ({
  id,
  slug: id,
  category: 'GREETINGS',
  fslGloss: id.toUpperCase(),
  filipinoMeaning: `Filipino ${id}`,
  englishMeaning: `English ${id}`,
  fslUsageNote: 'Synthetic demonstration.',
  creditSource: { title: 'Synthetic', verificationStatus: 'PROTOTYPE_SEED', url: null, reviewedBy: null, reviewedOn: null },
  scoringMode: 'SELF_CHECK_VIDEO',
  referenceMedia: [
    {
      type: 'VIDEO',
      src: '/media/demo.webm',
      description: 'Synthetic demo',
      captions: { src: '/media/demo.vtt', language: 'en' },
    },
  ],
});

const memoryRepository = (): CatalogRepositoryPort => ({
  readRawCatalog: () => ({
    schemaVersion: 1,
    modules: [
      { slug: 'first', titleFilipino: 'Una', titleEnglish: 'First', notes: [], signs: [selfCheckSign('one')] },
      { slug: 'second', titleFilipino: 'Ikalawa', titleEnglish: 'Second', notes: [], signs: [selfCheckSign('two')] },
    ],
  }),
});

describe('CatalogService', () => {
  it('looks up modules by exact slug only', () => {
    const service = createCatalogService(memoryRepository());
    expect(service.getModuleBySlug('second')?.titleEnglish).toBe('Second');
    expect(service.getModuleBySlug('missing-module')).toBeUndefined();
    expect(service.getModuleBySlug('SECOND')).toBeUndefined();
  });

  it('isolates callers from mutating a returned catalog', () => {
    const service = createCatalogService(memoryRepository());
    const first = service.loadFslCatalog();
    expect(() => {
      (first.modules[0].signs[0] as { id: string }).id = 'tampered';
    }).toThrow(TypeError);
    expect(service.loadFslCatalog().modules[0].signs[0].id).toBe('one');
  });

  it('refuses an invalid catalog instead of returning partial data', () => {
    const service = createCatalogService({ readRawCatalog: () => ({ schemaVersion: 2, modules: [] }) });
    expect(() => service.loadFslCatalog()).toThrow('INVALID_FSL_CATALOG');
  });
});
