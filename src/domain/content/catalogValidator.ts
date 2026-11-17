import type { ValidationIssue, ValidationResult } from './catalog.types';

type Issues = ValidationIssue[];
type Rec = Record<string, unknown>;

const isRecord = (value: unknown): value is Rec =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function validateFslCatalogSchema(rawJson: unknown): ValidationResult {
  const issues: Issues = [];
  if (!isRecord(rawJson)) {
    issues.push({ path: '$', code: 'INVALID_TYPE' });
  } else {
    if (rawJson.schemaVersion !== 1) issues.push({ path: 'schemaVersion', code: 'INVALID_VALUE' });
    if (!Array.isArray(rawJson.modules)) issues.push({ path: 'modules', code: 'INVALID_TYPE' });
  }
  return issues.length === 0 ? { valid: true, errors: [] } : { valid: false, errors: issues };
}
