import type { FslCatalog, LessonModule } from '../../domain/content/catalog.types';
import type { SignMatch } from '../../domain/content/signSearch';

/** Driving port: what the UI may ask about the FSL curriculum. */
export interface CatalogQueryPort {
  loadFslCatalog(): FslCatalog;
  getModuleBySlug(slug: string): LessonModule | undefined;
  /** Sign Dictionary: signs whose gloss or meaning starts a word with `query` (all when empty), optionally in one module. */
  searchSigns(query: string, moduleSlug?: string): SignMatch[];
}
