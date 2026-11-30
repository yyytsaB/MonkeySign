import { ArrowLeft, ChevronDown, Search } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { CatalogQueryPort } from '../../../ports/inbound/catalogQueryPort';
import { Mascot } from './Mascot';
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

/**
 * Look up any sign by its FSL gloss, English or Filipino word, optionally in one module; Practice opens its practice.
 * The Neon pass 4 design: a light grid of tiles (the page says once that they are prototypes), one result as a larger
 * card, and Mon when nothing matches.
 */
export default function SignDictionaryView({ catalog, search, onSearchChange, onPractice, returnTo, onBack, isMastered }: SignDictionaryViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const practiceButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => {
    const back = returnTo ? practiceButtons.current[returnTo] : null;
    (back ?? heading.current)?.focus();
  }, [returnTo]);

  const modules = catalog.loadFslCatalog().modules;
  const results = catalog.searchSigns(search.query, search.moduleSlug || undefined);
  const prototypes = results.length > 1 && results.some(({ sign }) => sign.creditSource.verificationStatus === 'PROTOTYPE_SEED');
  const card = ({ moduleSlug, sign }: (typeof results)[number], featured: boolean) => (
    <SignCard
      key={sign.id}
      sign={sign}
      variant={featured ? 'reference' : 'dictionary'}
      featured={featured}
      mastered={isMastered?.(sign.id) ?? false}
      onPractice={() => onPractice(moduleSlug, sign.id)}
      practiceButtonRef={(el) => void (practiceButtons.current[sign.id] = el)}
    />
  );
  return (
    <section aria-labelledby="dictionary-heading" className="dictionary-page">
      <div className="page-head">
        <div>
          <h2 id="dictionary-heading" ref={heading} tabIndex={-1}>
            Sign Dictionary
          </h2>
          <p className="page-lead">Find a sign by its FSL gloss, English or Filipino word, or one letter of the alphabet.</p>
        </div>
        <button type="button" onClick={onBack}>
          <ArrowLeft aria-hidden="true" size={16} /> Back
        </button>
      </div>
      <div className="dictionary-toolbar">
        <div className="field is-search">
          <label htmlFor="dictionary-search">Search signs</label>
          <span className="field-box">
            <Search aria-hidden="true" size={17} />
            <input
              id="dictionary-search"
              type="search"
              placeholder="e.g. salamat, hello, or A"
              value={search.query}
              onChange={(e) => onSearchChange({ ...search, query: e.target.value })}
            />
          </span>
        </div>
        <div className="field is-module">
          <label htmlFor="dictionary-module">Module</label>
          <span className="field-box">
            <select id="dictionary-module" value={search.moduleSlug} onChange={(e) => onSearchChange({ ...search, moduleSlug: e.target.value })}>
              <option value="">All modules</option>
              {modules.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.titleEnglish}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" size={17} />
          </span>
        </div>
      </div>
      <div className="dictionary-meta">
        <p id="dictionary-count" aria-live="polite">
          {results.length} sign{results.length === 1 ? '' : 's'}
        </p>
        {prototypes && <p className="proto-strip">Prototype references — pending FSL educator review</p>}
      </div>
      {results.length === 0 && (
        <div className="dictionary-empty">
          <Mascot pose="think" size={108} />
          <h3>No signs match</h3>
          <p>No signs match. Try the English or Filipino word, or one letter.</p>
        </div>
      )}
      {results.length === 1 && <div className="dictionary-one">{card(results[0], true)}</div>}
      {results.length > 1 && <div className="sign-grid is-dictionary">{results.map((r) => card(r, false))}</div>}
    </section>
  );
}
