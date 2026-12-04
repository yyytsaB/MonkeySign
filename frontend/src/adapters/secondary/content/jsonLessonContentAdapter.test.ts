import { describe, expect, it } from 'vitest';
import { createJsonLessonContentRepository } from './jsonLessonContentAdapter';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { validateLessonContent } from '../../../domain/lesson/lessonContent';

describe('shipped lesson content (prompts.json)', () => {
  const content = validateLessonContent(createJsonLessonContentRepository().readRawLessonContent());
  const modules = createCatalogService(createJsonCatalogRepository()).loadFslCatalog().modules;

  it('gives every greeting and phrase one reviewed scenario, and names only catalog signs', () => {
    const wanted = modules.filter((m) => !m.slug.startsWith('alphabet')).flatMap((m) => m.signs.map((s) => s.id));
    expect(content.situations.map((p) => p.signId).sort()).toEqual([...wanted].sort());
    expect(content.situations.every((p) => !p.draft)).toBe(true);
  });

  it('spells bonus words only with letters taught by that module and the ones before it', () => {
    expect(content.spellWords.map((l) => l.moduleSlug)).toEqual(['alphabet-a-m', 'alphabet-n-z']);
    for (const list of content.spellWords) {
      expect(list.draft).toBe(false);
      const upTo = modules.findIndex((m) => m.slug === list.moduleSlug);
      const taught = new Set(modules.slice(0, upTo + 1).flatMap((m) => m.signs.filter((s) => s.category === 'ALPHABET').map((s) => s.fslGloss)));
      for (const word of list.words) expect([...word].filter((letter) => !taught.has(letter)), word).toEqual([]);
    }
    expect(content.speedrunWords?.draft).toBe(false);
  });
});
