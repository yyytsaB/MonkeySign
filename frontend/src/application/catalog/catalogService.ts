import type { FslCatalog } from '../../domain/content/catalog.types';
import { validateFslCatalogSchema } from '../../domain/content/catalogValidator';
import { searchSigns } from '../../domain/content/signSearch';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { CatalogRepositoryPort } from '../../ports/outbound/catalogRepositoryPort';

export interface CatalogServiceOptions {
  /** Hide PROTOTYPE_SEED signs (and modules left empty). The composition root decides this. */
  reviewedOnly?: boolean;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function keepReviewed(catalog: FslCatalog): FslCatalog {
  const modules = catalog.modules
    .map((m) => ({ ...m, signs: m.signs.filter((s) => s.creditSource.verificationStatus === 'REVIEWED') }))
    .filter((m) => m.signs.length > 0);
  return { ...catalog, modules };
}

export function createCatalogService(
  repository: CatalogRepositoryPort,
  options: CatalogServiceOptions = {},
): CatalogQueryPort {
  // Validated once; the frozen result is safe to share between callers.
  let cached: FslCatalog | undefined;
  const loadFslCatalog = (): FslCatalog => {
    if (cached) return cached;
    const raw = repository.readRawCatalog();
    if (!validateFslCatalogSchema(raw).valid) throw new Error('INVALID_FSL_CATALOG');
    const catalog = raw as FslCatalog;
    cached = deepFreeze(options.reviewedOnly ? keepReviewed(catalog) : catalog);
    return cached;
  };
  return {
    loadFslCatalog,
    getModuleBySlug: (slug) => loadFslCatalog().modules.find((m) => m.slug === slug),
    searchSigns: (query, moduleSlug) => searchSigns(loadFslCatalog().modules, query, moduleSlug),
  };
}
