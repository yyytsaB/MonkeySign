// Composition root: the only place that knows every concrete adapter.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createCatalogService } from './application/catalog/catalogService';
import { App } from './adapters/primary/ui/App';
import { createJsonCatalogRepository } from './adapters/secondary/content/jsonCatalogRepositoryAdapter';
import { createLocalStorageThemeAdapter } from './adapters/secondary/storage/localStorageThemeAdapter';
import './styles.css';

const catalog = createCatalogService(createJsonCatalogRepository(), {
  reviewedOnly: import.meta.env.VITE_REVIEWED_ONLY === 'true',
});
const initialModuleSlug = new URLSearchParams(window.location.search).get('module') ?? undefined;

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App catalog={catalog} themeStorage={createLocalStorageThemeAdapter()} initialModuleSlug={initialModuleSlug} />
    </StrictMode>,
  );
}
