import type { ValidationIssue, ValidationResult } from './catalog.types';

type Issues = ValidationIssue[];
type Rec = Record<string, unknown>;

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const isRecord = (value: unknown): value is Rec =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isHttps = (value: unknown) => typeof value === 'string' && /^https:\/\/\S+$/.test(value);

function isCalendarDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Checks a required, non-blank string. Returns true when usable. */
function requireString(issues: Issues, value: unknown, path: string): value is string {
  if (value === undefined || value === null) issues.push({ path, code: 'REQUIRED' });
  else if (typeof value !== 'string') issues.push({ path, code: 'INVALID_TYPE' });
  else if (value.trim() === '') issues.push({ path, code: 'REQUIRED' });
  else return true;
  return false;
}

function requireSlug(issues: Issues, value: unknown, path: string, seen: Set<string>, duplicateCode: string) {
  if (!requireString(issues, value, path)) return;
  if (!KEBAB.test(value)) issues.push({ path, code: 'INVALID_VALUE' });
  else if (seen.has(value)) issues.push({ path, code: duplicateCode });
  else seen.add(value);
}

function validateCredit(issues: Issues, credit: unknown, path: string) {
  if (!isRecord(credit)) {
    issues.push({ path, code: credit === undefined ? 'REQUIRED' : 'INVALID_TYPE' });
    return;
  }
  requireString(issues, credit.title, `${path}.title`);
  const status = credit.verificationStatus;
  if (status === 'PROTOTYPE_SEED') {
    if (credit.url !== null && !isHttps(credit.url)) issues.push({ path: `${path}.url`, code: 'INVALID_VALUE' });
    if (credit.reviewedBy !== null) issues.push({ path: `${path}.reviewedBy`, code: 'INVALID_VALUE' });
    if (credit.reviewedOn !== null) issues.push({ path: `${path}.reviewedOn`, code: 'INVALID_VALUE' });
  } else if (status === 'REVIEWED') {
    if (credit.url === null || credit.url === undefined) issues.push({ path: `${path}.url`, code: 'REQUIRED' });
    else if (!isHttps(credit.url)) issues.push({ path: `${path}.url`, code: 'INVALID_VALUE' });
    requireString(issues, credit.reviewedBy, `${path}.reviewedBy`);
    if (requireString(issues, credit.reviewedOn, `${path}.reviewedOn`) && !isCalendarDate(credit.reviewedOn)) {
      issues.push({ path: `${path}.reviewedOn`, code: 'INVALID_VALUE' });
    }
  } else {
    issues.push({ path: `${path}.verificationStatus`, code: status === undefined ? 'REQUIRED' : 'INVALID_VALUE' });
  }
}

interface Seen {
  ids: Set<string>;
  slugs: Set<string>;
}

function validateSign(issues: Issues, sign: unknown, path: string, seen: Seen) {
  if (!isRecord(sign)) {
    issues.push({ path, code: 'INVALID_TYPE' });
    return;
  }
  if (requireString(issues, sign.id, `${path}.id`)) {
    if (seen.ids.has(sign.id)) issues.push({ path: `${path}.id`, code: 'DUPLICATE_ID' });
    else seen.ids.add(sign.id);
  }
  requireSlug(issues, sign.slug, `${path}.slug`, seen.slugs, 'DUPLICATE_SLUG');
  if (!['ALPHABET', 'GREETINGS', 'COMMON_PHRASES'].includes(sign.category as string)) {
    issues.push({ path: `${path}.category`, code: sign.category === undefined ? 'REQUIRED' : 'INVALID_VALUE' });
  }
  requireString(issues, sign.fslGloss, `${path}.fslGloss`);
  requireString(issues, sign.filipinoMeaning, `${path}.filipinoMeaning`);
  requireString(issues, sign.englishMeaning, `${path}.englishMeaning`);
  if (typeof sign.fslUsageNote !== 'string') {
    issues.push({ path: `${path}.fslUsageNote`, code: sign.fslUsageNote === undefined ? 'REQUIRED' : 'INVALID_TYPE' });
  }
  validateCredit(issues, sign.creditSource, `${path}.creditSource`);
}

function validateModule(issues: Issues, mod: unknown, path: string, moduleSlugs: Set<string>, seen: Seen) {
  if (!isRecord(mod)) {
    issues.push({ path, code: 'INVALID_TYPE' });
    return;
  }
  requireSlug(issues, mod.slug, `${path}.slug`, moduleSlugs, 'DUPLICATE_SLUG');
  requireString(issues, mod.titleFilipino, `${path}.titleFilipino`);
  requireString(issues, mod.titleEnglish, `${path}.titleEnglish`);
  if (!Array.isArray(mod.notes) || mod.notes.some((note) => typeof note !== 'string')) {
    issues.push({ path: `${path}.notes`, code: mod.notes === undefined ? 'REQUIRED' : 'INVALID_TYPE' });
  }
  if (!Array.isArray(mod.signs)) {
    issues.push({ path: `${path}.signs`, code: mod.signs === undefined ? 'REQUIRED' : 'INVALID_TYPE' });
    return;
  }
  mod.signs.forEach((sign, i) => validateSign(issues, sign, `${path}.signs[${i}]`, seen));
}

export function validateFslCatalogSchema(rawJson: unknown): ValidationResult {
  const issues: Issues = [];
  if (!isRecord(rawJson)) {
    issues.push({ path: '$', code: 'INVALID_TYPE' });
  } else {
    if (rawJson.schemaVersion !== 1) {
      issues.push({ path: 'schemaVersion', code: rawJson.schemaVersion === undefined ? 'REQUIRED' : 'INVALID_VALUE' });
    }
    if (!Array.isArray(rawJson.modules)) {
      issues.push({ path: 'modules', code: rawJson.modules === undefined ? 'REQUIRED' : 'INVALID_TYPE' });
    } else {
      const moduleSlugs = new Set<string>();
      const seen: Seen = { ids: new Set(), slugs: new Set() };
      rawJson.modules.forEach((mod, i) => validateModule(issues, mod, `modules[${i}]`, moduleSlugs, seen));
    }
  }
  return issues.length === 0 ? { valid: true, errors: [] } : { valid: false, errors: issues };
}
