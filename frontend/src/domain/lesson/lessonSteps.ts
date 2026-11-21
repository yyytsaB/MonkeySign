import type { FslSignItem } from '../content/catalog.types';

/**
 * Exercises answered by sign id: see the sign and pick its meaning; read the meaning and pick its picture; or
 * sign it to the camera from memory (SIGN_IT), whose options are the picture card pick used without a camera.
 */
export type ExerciseKind = 'PICK_MEANING' | 'PICK_SIGN' | 'SIGN_IT';

/**
 * One screen of a lesson: a new sign's introduction; a choice between sign ids (one of them `signId`); or
 * matching pairs, where left and right list the same sign ids in different orders (left shows each sign's
 * picture when `withPictures`, else its Filipino meaning; right shows English meanings).
 */
export type LessonStep =
  | { kind: 'INTRO'; signId: string }
  | { kind: ExerciseKind; signId: string; optionIds: readonly string[] }
  | { kind: 'MATCH_PAIRS'; leftIds: readonly string[]; rightIds: readonly string[]; withPictures: boolean };

type Exercise = Exclude<LessonStep, { kind: 'INTRO' }>;

const MAX_OPTIONS = 4;
const MAX_PAIRS = 4;
/** Camera steps per lesson: signing from memory is slow, so a few signs, not all of them. */
const MAX_SIGN_IT = 2;

const shuffle = <T>(items: readonly T[], random: () => number): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const pictureOf = (sign: FslSignItem) => sign.referenceMedia.find((m) => m.type === 'ILLUSTRATION')?.src;

/**
 * Signs of `pool` whose `media(sign)` exists and no other sign in `everySign` uses: shared placeholder media
 * cannot tell signs apart.
 */
const withOwnMedia = (
  pool: readonly FslSignItem[],
  everySign: readonly FslSignItem[],
  media: (sign: FslSignItem) => string | undefined,
) => {
  const uses = new Map<string, number>();
  for (const s of everySign) for (const m of s.referenceMedia) uses.set(m.src, (uses.get(m.src) ?? 0) + 1);
  return new Set(pool.filter((s) => (uses.get(media(s) ?? '') ?? 0) === 1).map((s) => s.id));
};

/**
 * Orders exercises from queues given easiest first. Each turn takes the head of the fullest queue that is
 * ready and would not make one type three in a row (ties go to the easier queue). A sign's PICK_SIGN is
 * ready only once its PICK_MEANING is at least two steps back (recognition before recall, spaced apart).
 */
function mix(queues: Exercise[][]): Exercise[] {
  const out: Exercise[] = [];
  const recognisedAt = new Map<string, number>();
  const recognisable = new Set(queues.flat().flatMap((e) => (e.kind === 'PICK_MEANING' ? [e.signId] : [])));
  const ready = (e: Exercise) =>
    e.kind !== 'PICK_SIGN' || !recognisable.has(e.signId) || out.length - (recognisedAt.get(e.signId) ?? out.length) >= 2;
  const tripled = (e: Exercise) => out.length >= 2 && out.at(-1)?.kind === e.kind && out.at(-2)?.kind === e.kind;
  for (let open = queues.filter((q) => q.length); open.length; open = queues.filter((q) => q.length)) {
    const heads = open.filter((q) => ready(q[0]));
    const valid = heads.filter((q) => !tripled(q[0]));
    const pool = valid.length ? valid : heads.length ? heads : open;
    const next = pool.reduce((best, q) => (q.length > best.length ? q : best)).shift()!;
    if (next.kind === 'PICK_MEANING') recognisedAt.set(next.signId, out.length);
    out.push(next);
  }
  return out;
}

/**
 * The screens of a lesson: each new sign introduced in catalog order, then the exercises mixed (see `mix`):
 * "pick the meaning" for every sign with its own media, one "match the pairs" of up to four lesson signs,
 * and "pick the picture" when the module has at least four distinct pictures; then, last, "sign it" for up to
 * two camera-scorable signs that also have a picture card pick.
 * Options come from the lesson's signs first, then the rest of the module; `random` (0 <= r < 1) orders them.
 * `everySign` (the whole catalog; defaults to the module) is where shared placeholder media are looked for.
 */
export function buildLessonSteps(
  lesson: readonly FslSignItem[],
  module: readonly FslSignItem[],
  random: () => number,
  everySign: readonly FslSignItem[] = module,
): LessonStep[] {
  const lessonIds = new Set(lesson.map((s) => s.id));
  const choose = (kind: ExerciseKind, signId: string, eligible: ReadonlySet<string>): Exercise => {
    const others = (inLesson: boolean) =>
      shuffle(
        module.filter((s) => s.id !== signId && eligible.has(s.id) && lessonIds.has(s.id) === inLesson).map((s) => s.id),
        random,
      );
    const distractors = [...others(true), ...others(false)].slice(0, MAX_OPTIONS - 1);
    return { kind, signId, optionIds: shuffle([signId, ...distractors], random) };
  };

  const everyone = new Set(module.map((s) => s.id));
  const meaningSubjects = withOwnMedia(module, everySign, (s) => s.referenceMedia[0]?.src);
  const pictured = withOwnMedia(module, everySign, pictureOf);
  const withPictures = pictured.size >= MAX_OPTIONS;
  const order = shuffle(lesson, random); // picking the picture follows the order meanings were asked in
  const meanings = order.filter((s) => meaningSubjects.has(s.id)).map((s) => choose('PICK_MEANING', s.id, everyone));
  const pictures = withPictures ? order.filter((s) => pictured.has(s.id)).map((s) => choose('PICK_SIGN', s.id, pictured)) : [];
  const pairIds = shuffle(lesson.filter((s) => !withPictures || pictured.has(s.id)), random)
    .slice(0, MAX_PAIRS)
    .map((s) => s.id);
  const match: Exercise[] =
    pairIds.length >= 2 ? [{ kind: 'MATCH_PAIRS', leftIds: pairIds, rightIds: shuffle(pairIds, random), withPictures }] : [];
  const signIts = withPictures
    ? shuffle(lesson, random)
        .filter((s) => s.scoringMode !== 'SELF_CHECK_VIDEO' && pictured.has(s.id))
        .slice(0, MAX_SIGN_IT)
        .map((s) => choose('SIGN_IT', s.id, pictured))
    : [];
  return [...lesson.map((s): LessonStep => ({ kind: 'INTRO', signId: s.id })), ...mix([meanings, match, pictures]), ...signIts];
}

/** True only when `answerId` is the sign an exercise answered by sign id asks about. */
export const checkAnswer = (step: LessonStep, answerId: string): boolean =>
  'optionIds' in step && step.signId === answerId;

/** A missed exercise asked again at the end of the lesson, with its options (or both match columns) reshuffled. */
export function retryStep(step: LessonStep, random: () => number): LessonStep {
  if (step.kind === 'MATCH_PAIRS') return { ...step, leftIds: shuffle(step.leftIds, random), rightIds: shuffle(step.rightIds, random) };
  if ('optionIds' in step) return { ...step, optionIds: shuffle(step.optionIds, random) };
  return step;
}
