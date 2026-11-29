import { useEffect, useRef } from 'react';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import { SignCard } from './SignReference';

export interface DictionarySearch {
  query: string;
  /** '' = all modules. */
  moduleSlug: string;
}

export interface SignDictionaryViewProps {
  catalog: CatalogQueryPort;
  /** Kept by the app, so the results are still there after a sign's practice. */
  search: DictionarySearch;
  onSearchChange: (search: DictionarySearch) => void;
  onPractice: (moduleSlug: string, signId: string) => void;
  /** Back from a sign's practice: focus returns to that sign's Practice button. */
  returnTo: string | null;
  onBack: () => void;
  /** A sign reached full mastery on this device: its card shows a "Mastered" tick. */
  isMastered?: (signId: string) => boolean;
}

/** Look up any sign by its FSL gloss, English or Filipino word, optionally in one module; Practice opens its practice. */
export default function SignDictionaryView({ catalog, search, onSearchChange, onPractice, returnTo, onBack, isMastered }: SignDictionaryViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const practiceButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => {
    const back = returnTo ? practiceButtons.current[returnTo] : null;
    (back ?? heading.current)?.focus();
  }, [returnTo]);

  const modules = catalog.loadFslCatalog().modules;
  const results = catalog.searchSigns(search.query, search.moduleSlug || undefined);
  return (
    <section aria-labelledby="dictionary-heading">
      <h2 id="dictionary-heading" ref={heading} tabIndex={-1}>
        Sign Dictionary
      </h2>
      <button type="button" onClick={onBack}>
        Back
      </button>
      <p>Find a sign by its FSL gloss, English or Filipino word, or one letter of the alphabet.</p>
      <p>
        <label>
          Search signs{' '}
          <input type="search" value={search.query} onChange={(e) => onSearchChange({ ...search, query: e.target.value })} />
        </label>
      </p>
      <p>
        <label>
          Module{' '}
          <select value={search.moduleSlug} onChange={(e) => onSearchChange({ ...search, moduleSlug: e.target.value })}>
            <option value="">All modules</option>
            {modules.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.titleEnglish}
              </option>
            ))}
          </select>
        </label>
      </p>
      <p id="dictionary-count" aria-live="polite">
        {results.length} sign{results.length === 1 ? '' : 's'}
      </p>
      {results.length === 0 && <p>No signs match. Try the English or Filipino word, or one letter.</p>}
      <div className="sign-grid">
        {results.map(({ moduleSlug, sign }) => (
          <SignCard
            key={sign.id}
            sign={sign}
            mastered={isMastered?.(sign.id) ?? false}
            onPractice={() => onPractice(moduleSlug, sign.id)}
            practiceButtonRef={(el) => void (practiceButtons.current[sign.id] = el)}
          />
        ))}
      </div>
    </section>
  );
}
