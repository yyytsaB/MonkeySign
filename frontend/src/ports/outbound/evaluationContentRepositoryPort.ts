/** Driven port: supplies raw, not-yet-validated evaluation content (Pre/Post-Test signs, SUS statements). */
export interface EvaluationContentRepositoryPort {
  readRawEvaluationContent(): unknown;
}
