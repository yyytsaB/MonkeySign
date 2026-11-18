// Composition root: the only place that knows every concrete adapter.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createCatalogService } from './application/catalog/catalogService';
import { createPracticeSessionService } from './application/practice/practiceSessionService';
import { App } from './adapters/primary/ui/App';
import { createJsonCatalogRepository } from './adapters/secondary/content/jsonCatalogRepositoryAdapter';
import { createLocalStorageThemeAdapter } from './adapters/secondary/storage/localStorageThemeAdapter';
import './styles.css';

const catalog = createCatalogService(createJsonCatalogRepository(), {
  reviewedOnly: import.meta.env.VITE_REVIEWED_ONLY === 'true',
});
const practice = createPracticeSessionService(catalog, () => {
  throw new Error('UNSUPPORTED');
});
const params = new URLSearchParams(window.location.search);
const initialModuleSlug = params.get('module') ?? undefined;
const initialPracticeId = params.get('practice') ?? undefined;

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App
        catalog={catalog}
        practice={practice}
        themeStorage={createLocalStorageThemeAdapter()}
        initialModuleSlug={initialModuleSlug}
        initialPracticeId={initialPracticeId}
      />
    </StrictMode>,
  );
}
