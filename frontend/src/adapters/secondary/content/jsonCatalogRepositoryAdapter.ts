import type { CatalogRepositoryPort } from '../../../ports/outbound/catalogRepositoryPort';
import fslJson from '../../../content/fsl.json';

export function createJsonCatalogRepository(): CatalogRepositoryPort {
  return { readRawCatalog: () => fslJson };
}
