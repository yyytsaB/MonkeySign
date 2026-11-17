import type { FslCatalog, LessonModule } from '../../domain/content/catalog.types';

/** Driving port: what the UI may ask about the FSL curriculum. */
export interface CatalogQueryPort {
  loadFslCatalog(): FslCatalog;
  getModuleBySlug(slug: string): LessonModule | undefined;
}
