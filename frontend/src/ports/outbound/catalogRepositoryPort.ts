/** Driven port: supplies raw, not-yet-validated curriculum data. */
export interface CatalogRepositoryPort {
  readRawCatalog(): unknown;
}
