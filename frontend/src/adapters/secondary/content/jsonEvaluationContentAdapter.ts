import type { EvaluationContentRepositoryPort } from '../../../ports/outbound/evaluationContentRepositoryPort';
import evaluationJson from '../../../content/evaluation.json';

export function createJsonEvaluationContentRepository(): EvaluationContentRepositoryPort {
  return { readRawEvaluationContent: () => evaluationJson };
}
