import type { FslCatalog } from '../../domain/content/catalog.types';
import { validateFslCatalogSchema } from '../../domain/content/catalogValidator';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { CatalogRepositoryPort } from '../../ports/outbound/catalogRepositoryPort';

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

export function createCatalogService(repository: CatalogRepositoryPort): CatalogQueryPort {
  const loadFslCatalog = (): FslCatalog => {
    const raw = repository.readRawCatalog();
    if (!validateFslCatalogSchema(raw).valid) throw new Error('INVALID_FSL_CATALOG');
    return deepFreeze(raw as FslCatalog);
  };
  return {
    loadFslCatalog,
    getModuleBySlug: (slug) => loadFslCatalog().modules.find((m) => m.slug === slug),
  };
}
