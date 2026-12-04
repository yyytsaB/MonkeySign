import { describe, expect, it } from 'vitest';
import { createJsonEvaluationContentRepository } from './jsonEvaluationContentAdapter';
import { createJsonCatalogRepository } from './jsonCatalogRepositoryAdapter';
import { createCatalogService } from '../../../application/catalog/catalogService';
import { validateEvaluationContent } from '../../../domain/evaluation/evaluationContent';

describe('shipped evaluation content (evaluation.json)', () => {
  const ids = new Set(createCatalogService(createJsonCatalogRepository()).loadFslCatalog().modules.flatMap((m) => m.signs.map((s) => s.id)));
  const content = validateEvaluationContent(createJsonEvaluationContentRepository().readRawEvaluationContent(), ids);

  it('is a REVIEWED set of ten items: the confusable letters A E S T M N and Hello, Thank you, Yes, No', () => {
    expect(content.status).toBe('REVIEWED');
    expect(content.items.map((i) => i.signId)).toEqual([
      'alphabet-a', 'alphabet-e', 'alphabet-s', 'alphabet-t', 'alphabet-m', 'alphabet-n', 'hello', 'thank-you', 'yes', 'no',
    ]);
  });

  it('keeps the right answer in different places so position gives nothing away', () => {
    const positions = content.items.map((i) => i.options.indexOf(i.signId));
    expect(new Set(positions).size).toBeGreaterThanOrEqual(3);
  });

  it('carries the ten standard SUS statements with their source', () => {
    expect(content.sus.statements).toHaveLength(10);
    expect(content.sus.statements[0]).toBe('I think that I would like to use this system frequently.');
    expect(content.sus.statements[9]).toBe('I needed to learn a lot of things before I could get going with this system.');
    expect(content.sus.attribution).toContain('Brooke');
  });
});
