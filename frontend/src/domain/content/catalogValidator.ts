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
    // The team's own recordings and captures have no public link: url null; a link given must be https.
    if (credit.url === undefined) issues.push({ path: `${path}.url`, code: 'REQUIRED' });
    else if (credit.url !== null && !isHttps(credit.url)) issues.push({ path: `${path}.url`, code: 'INVALID_VALUE' });
    requireString(issues, credit.reviewedBy, `${path}.reviewedBy`);
    if (requireString(issues, credit.reviewedOn, `${path}.reviewedOn`) && !isCalendarDate(credit.reviewedOn)) {
      issues.push({ path: `${path}.reviewedOn`, code: 'INVALID_VALUE' });
    }
  } else {
    issues.push({ path: `${path}.verificationStatus`, code: status === undefined ? 'REQUIRED' : 'INVALID_VALUE' });
  }
}

const isMediaPath = (value: unknown) =>
  typeof value === 'string' && (/^\/media\/\S+$/.test(value) || isHttps(value));

const isPositiveInteger = (value: unknown) => Number.isInteger(value) && (value as number) > 0;

/** Returns true when at least one fully captioned VIDEO is present. */
function validateMedia(issues: Issues, media: unknown, path: string): boolean {
  if (!Array.isArray(media) || media.length === 0) {
    issues.push({ path, code: Array.isArray(media) || media === undefined ? 'REQUIRED' : 'INVALID_TYPE' });
    return false;
  }
  let captionedVideo = false;
  media.forEach((item, i) => {
    const at = `${path}[${i}]`;
    if (!isRecord(item)) {
      issues.push({ path: at, code: 'INVALID_TYPE' });
      return;
    }
    if (item.type !== 'ILLUSTRATION' && item.type !== 'VIDEO') {
      issues.push({ path: `${at}.type`, code: 'INVALID_VALUE' });
      return;
    }
    if (!isMediaPath(item.src)) issues.push({ path: `${at}.src`, code: item.src === undefined ? 'REQUIRED' : 'INVALID_VALUE' });
    requireString(issues, item.description, `${at}.description`);
    if (item.type !== 'VIDEO') return;
    const captions = item.captions;
    if (!isRecord(captions)) {
      issues.push({ path: `${at}.captions`, code: 'MISSING_CAPTIONS' });
      return;
    }
    const before = issues.length;
    if (!isMediaPath(captions.src)) issues.push({ path: `${at}.captions.src`, code: 'INVALID_VALUE' });
    if (captions.language !== 'fil' && captions.language !== 'en') {
      issues.push({ path: `${at}.captions.language`, code: 'INVALID_VALUE' });
    }
    if (issues.length === before) captionedVideo = true;
  });
  return captionedVideo;
}

function validateFrame(issues: Issues, frame: unknown, path: string) {
  if (!isRecord(frame)) {
    issues.push({ path, code: frame === undefined ? 'REQUIRED' : 'INVALID_TYPE' });
    return;
  }
  const points = frame.landmarks;
  if (!Array.isArray(points) || points.length !== 21) {
    issues.push({ path: `${path}.landmarks`, code: Array.isArray(points) ? 'INVALID_VALUE' : 'INVALID_TYPE' });
  } else {
    points.forEach((point, i) => {
      const at = `${path}.landmarks[${i}]`;
      if (!isRecord(point)) {
        issues.push({ path: at, code: 'INVALID_TYPE' });
        return;
      }
      for (const axis of ['x', 'y', 'z'] as const) {
        if (!Number.isFinite(point[axis])) issues.push({ path: `${at}.${axis}`, code: 'INVALID_VALUE' });
      }
    });
  }
  if (!isPositiveInteger(frame.width)) issues.push({ path: `${path}.width`, code: 'INVALID_VALUE' });
  if (!isPositiveInteger(frame.height)) issues.push({ path: `${path}.height`, code: 'INVALID_VALUE' });
}

function validatePose(issues: Issues, pose: unknown, path: string) {
  if (!isRecord(pose)) {
    issues.push({ path, code: 'INVALID_TYPE' });
    return;
  }
  validateFrame(issues, pose.frame, `${path}.frame`);
  if (pose.handedness !== 'RIGHT' && pose.handedness !== 'LEFT') {
    issues.push({ path: `${path}.handedness`, code: 'INVALID_VALUE' });
  }
}

const isFiniteNumber = (value: unknown): value is number => Number.isFinite(value);

function validateMotion(issues: Issues, motion: unknown, path: string) {
  if (!isRecord(motion)) {
    issues.push({ path, code: 'INVALID_TYPE' });
    return;
  }
  validatePose(issues, motion.startPose, `${path}.startPose`);
  validatePose(issues, motion.endPose, `${path}.endPose`);
  for (const key of ['alternateStartPoses', 'alternateEndPoses'] as const) {
    const poses = motion[key];
    if (poses === undefined) continue;
    if (!Array.isArray(poses)) issues.push({ path: `${path}.${key}`, code: 'INVALID_TYPE' });
    else if (poses.length === 0) issues.push({ path: `${path}.${key}`, code: 'INVALID_VALUE' });
    else poses.forEach((pose, i) => validatePose(issues, pose, `${path}.${key}[${i}]`));
  }
  const index = motion.trackedPointIndex;
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) > 20) {
    issues.push({ path: `${path}.trackedPointIndex`, code: 'INVALID_VALUE' });
  }
  validateStroke(issues, motion, path);
  const { minDurationMs: min, maxDurationMs: max } = motion;
  const minOk = isFiniteNumber(min) && min > 0;
  if (!minOk) issues.push({ path: `${path}.minDurationMs`, code: 'INVALID_VALUE' });
  if (!isFiniteNumber(max) || (minOk && max < (min as number)) || max <= 0) {
    issues.push({ path: `${path}.maxDurationMs`, code: 'INVALID_VALUE' });
  }
  const toAndFro = motion.toAndFro;
  if (toAndFro !== undefined) {
    // A wave or circles: a path to travel and a pattern; not with strokes or parts.
    if (!isRecord(toAndFro)) issues.push({ path: `${path}.toAndFro`, code: 'INVALID_TYPE' });
    else {
      const pathOk = isFiniteNumber(toAndFro.pathPalmUnits) && (toAndFro.pathPalmUnits as number) > 0;
      const patternOk = toAndFro.pattern === 'SIDE_TO_SIDE' || toAndFro.pattern === 'CIRCLES';
      if (!pathOk || !patternOk || motion.segments !== undefined || motion.parts !== undefined) {
        issues.push({ path: `${path}.toAndFro`, code: 'INVALID_VALUE' });
      }
    }
  }
  const towardBody = motion.towardBody;
  if (towardBody !== undefined) {
    // Brought in toward the body: the share of its start size the palm shrinks to; on its own.
    if (!isRecord(towardBody)) issues.push({ path: `${path}.towardBody`, code: 'INVALID_TYPE' });
    else {
      const shrinkOk = isFiniteNumber(towardBody.shrinkTo) && (towardBody.shrinkTo as number) > 0 && (towardBody.shrinkTo as number) < 1;
      if (!shrinkOk || motion.segments !== undefined || motion.parts !== undefined || motion.toAndFro !== undefined) {
        issues.push({ path: `${path}.towardBody`, code: 'INVALID_VALUE' });
      }
    }
  }
  const parts = motion.parts;
  if (parts !== undefined) {
    // A compound sign's two words, each a held handshape (the start and the end keyframe); not with strokes.
    if (!Array.isArray(parts)) issues.push({ path: `${path}.parts`, code: 'INVALID_TYPE' });
    else if (parts.length !== 2 || !parts.every((p) => typeof p === 'string' && p.trim() !== '') || motion.segments !== undefined) {
      issues.push({ path: `${path}.parts`, code: 'INVALID_VALUE' });
    }
  }
  const segments = motion.segments;
  if (segments === undefined) return;
  if (!Array.isArray(segments)) issues.push({ path: `${path}.segments`, code: 'INVALID_TYPE' });
  else if (segments.length < 2) issues.push({ path: `${path}.segments`, code: 'INVALID_VALUE' });
  else {
    segments.forEach((segment, i) => {
      if (isRecord(segment)) validateStroke(issues, segment, `${path}.segments[${i}]`);
      else issues.push({ path: `${path}.segments[${i}]`, code: 'INVALID_TYPE' });
    });
  }
}

/** One movement's direction, minimum size and direction tolerance (a whole motion or one of its strokes). */
function validateStroke(issues: Issues, stroke: Rec, path: string) {
  const d = stroke.expectedDisplacement;
  if (!isRecord(d) || ![d.dx, d.dy, d.dz].every(isFiniteNumber) || Math.hypot(d.dx as number, d.dy as number, d.dz as number) <= 1e-8) {
    issues.push({ path: `${path}.expectedDisplacement`, code: 'INVALID_VALUE' });
  }
  const minDisplacement = stroke.minDisplacementPalmUnits;
  if (!isFiniteNumber(minDisplacement) || minDisplacement <= 0) {
    issues.push({ path: `${path}.minDisplacementPalmUnits`, code: 'INVALID_VALUE' });
  }
  const cosine = stroke.directionToleranceCosine;
  if (!isFiniteNumber(cosine) || cosine <= 0 || cosine > 1) {
    issues.push({ path: `${path}.directionToleranceCosine`, code: 'INVALID_VALUE' });
  }
}

/** A two-hand sign's other hand: its poses (the opposite hand of the main one), its places and their tolerance. */
function validateOtherHand(issues: Issues, sign: Rec, path: string) {
  const other = sign.otherHand;
  if (other === undefined) return;
  if (sign.scoringMode === 'SELF_CHECK_VIDEO') {
    issues.push({ path, code: 'UNEXPECTED_OTHER_HAND' });
    return;
  }
  if (!isRecord(other)) {
    issues.push({ path, code: 'INVALID_TYPE' });
    return;
  }
  const mainHand = isRecord(sign.targetPose) ? sign.targetPose.handedness : undefined;
  for (const key of ['startPose', 'endPose'] as const) {
    const pose = other[key];
    validatePose(issues, pose, `${path}.${key}`);
    if (isRecord(pose) && pose.handedness === mainHand) issues.push({ path: `${path}.${key}.handedness`, code: 'INVALID_VALUE' });
  }
  for (const key of ['startOffset', 'endOffset'] as const) {
    const offset = other[key];
    if (!isRecord(offset) || ![offset.dx, offset.dy].every(isFiniteNumber)) issues.push({ path: `${path}.${key}`, code: 'INVALID_VALUE' });
  }
  const tolerance = other.offsetTolerancePalmUnits;
  if (!isFiniteNumber(tolerance) || tolerance <= 0) issues.push({ path: `${path}.offsetTolerancePalmUnits`, code: 'INVALID_VALUE' });
}

function validateScoring(issues: Issues, sign: Rec, path: string, hasCaptionedVideo: boolean) {
  const target = `${path}.targetPose`;
  const motion = `${path}.targetMotion`;
  switch (sign.scoringMode) {
    case 'STATIC_POSE':
      if (sign.targetPose === undefined) issues.push({ path: target, code: 'MISSING_TARGET_POSE' });
      else validatePose(issues, sign.targetPose, target);
      if (sign.targetMotion !== undefined) issues.push({ path: motion, code: 'UNEXPECTED_TARGET_MOTION' });
      break;
    case 'MOTION_SEQUENCE': {
      if (sign.targetPose === undefined) issues.push({ path: target, code: 'MISSING_TARGET_POSE' });
      else validatePose(issues, sign.targetPose, target);
      const reviewed = isRecord(sign.creditSource) && sign.creditSource.verificationStatus === 'REVIEWED';
      if (sign.targetMotion === undefined || sign.targetMotion === null) {
        if (reviewed) issues.push({ path: motion, code: 'MISSING_TARGET_MOTION' });
      } else {
        validateMotion(issues, sign.targetMotion, motion);
      }
      break;
    }
    case 'SELF_CHECK_VIDEO':
      if (sign.targetPose !== undefined) issues.push({ path: target, code: 'UNEXPECTED_TARGET_POSE' });
      if (sign.targetMotion !== undefined) issues.push({ path: motion, code: 'UNEXPECTED_TARGET_MOTION' });
      if (!hasCaptionedVideo) issues.push({ path: `${path}.referenceMedia`, code: 'MISSING_CAPTIONS' });
      break;
    default:
      issues.push({ path: `${path}.scoringMode`, code: sign.scoringMode === undefined ? 'REQUIRED' : 'INVALID_VALUE' });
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
  const hasCaptionedVideo = validateMedia(issues, sign.referenceMedia, `${path}.referenceMedia`);
  validateScoring(issues, sign, path, hasCaptionedVideo);
  validateOtherHand(issues, sign, `${path}.otherHand`);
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
