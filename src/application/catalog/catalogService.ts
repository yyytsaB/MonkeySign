import type { FslCatalog } from '../../domain/content/catalog.types';
import { validateFslCatalogSchema } from '../../domain/content/catalogValidator';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { CatalogRepositoryPort } from '../../ports/outbound/catalogRepositoryPort';

export function createCatalogService(repository: CatalogRepositoryPort): CatalogQueryPort {
  const loadFslCatalog = (): FslCatalog => {
    const raw = repository.readRawCatalog();
    if (!validateFslCatalogSchema(raw).valid) throw new Error('INVALID_FSL_CATALOG');
    return raw as FslCatalog;
  };
  return {
    loadFslCatalog,
    getModuleBySlug: () => undefined,
  };
}
