import type { FslSignItem } from '../content/catalog.types';
import { normalizeLandmarks, scorePoseSimilarity, type NormalizedPose } from '../pose/poseMath';
import type { SituationalPrompt } from './lessonContent';

/**
 * Exercises answered by sign id: see the sign and pick its meaning; read the meaning and pick its picture;
 * or sign it to the camera from memory (SIGN_IT), whose options are the picture card pick used without a camera.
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
  /** Read a daily-life scenario, pick the sign it calls for (by its meaning). */
  | { kind: 'SITUATION'; signId: string; optionIds: readonly string[]; prompt: SituationalPrompt }
  | { kind: 'MATCH_PAIRS'; leftIds: readonly string[]; rightIds: readonly string[]; withPictures: boolean }
  /** Fingerspell `word`: its letter signs in order (`letterIds`), from picture tiles or by camera. */
  | { kind: 'SPELL_WORD'; word: string; letterIds: readonly string[]; tileIds: readonly string[] };

type Exercise = Exclude<LessonStep, { kind: 'INTRO' | 'SPELL_WORD' }>;

const MAX_OPTIONS = 4;
const MAX_PAIRS = 4;
/** Camera steps per lesson: signing from memory is slow, so a few signs, not all of them. */
const MAX_SIGN_IT = 2;
/** Picture tiles besides a word's own letters. */
const SPELL_DISTRACTORS = 3;
/** Questions in a module quiz (fewer when fewer signs are in its pool). */
const QUIZ_SIZE = 8;

export const shuffle = <T>(items: readonly T[], random: () => number): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/**
 * Up to four options for asking about `signId`: it, plus distractors from `eligible` signs of `pool`, the
 * `preferred` ones (this lesson's, or the quiz pool's) first; all in a `random` order.
 */
const optionPicker =
  (preferred: ReadonlySet<string>, random: () => number) =>
  (signId: string, eligible: ReadonlySet<string>, pool: readonly FslSignItem[]) => {
    const others = (first: boolean) =>
      shuffle(
        pool.filter((s) => s.id !== signId && eligible.has(s.id) && preferred.has(s.id) === first).map((s) => s.id),
        random,
      );
    const distractors = [...others(true), ...others(false)].slice(0, MAX_OPTIONS - 1);
    return shuffle([signId, ...distractors], random);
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
 * Orders exercises from queues given easiest first. Each turn takes the first ready exercise of the fullest queue that
 * has one and would not make one type three in a row (ties go to the easier queue). A sign's PICK_SIGN (or scenario) is
 * ready only once its PICK_MEANING is at least two steps back (recognition before recall, spaced apart).
 */
function mix(queues: Exercise[][]): Exercise[] {
  const out: Exercise[] = [];
  const recognisedAt = new Map<string, number>();
  const recognisable = new Set(queues.flat().flatMap((e) => (e.kind === 'PICK_MEANING' ? [e.signId] : [])));
  const ready = (e: Exercise) =>
    (e.kind !== 'PICK_SIGN' && e.kind !== 'SITUATION') || !recognisable.has(e.signId) || out.length - (recognisedAt.get(e.signId) ?? out.length) >= 2;
  const tripled = (e: Exercise) => out.length >= 2 && out.at(-1)?.kind === e.kind && out.at(-2)?.kind === e.kind;
  const firstReady = (q: Exercise[]) => q.findIndex(ready);
  for (let open = queues.filter((q) => q.length); open.length; open = queues.filter((q) => q.length)) {
    const heads = open.filter((q) => firstReady(q) >= 0);
    const valid = heads.filter((q) => !tripled(q[firstReady(q)]));
    const pool = valid.length ? valid : heads.length ? heads : open;
    const queue = pool.reduce((best, q) => (q.length > best.length ? q : best));
    const next = queue.splice(Math.max(0, firstReady(queue)), 1)[0];
    if (next.kind === 'PICK_MEANING') recognisedAt.set(next.signId, out.length);
    out.push(next);
  }
  return out;
}

/**
 * The exercises a lesson's signs allow, each built on request (`random` is drawn only then). Options come from the
 * lesson's signs first, then the rest of the module (for scenarios: of every sign with a scenario). `everySign` (the
 * whole catalog; defaults to the module) is where shared placeholder media are looked for.
 */
function lessonKit(
  lesson: readonly FslSignItem[],
  module: readonly FslSignItem[],
  random: () => number,
  everySign: readonly FslSignItem[],
  prompts: readonly SituationalPrompt[],
) {
  const pick = optionPicker(new Set(lesson.map((s) => s.id)), random);
  const choose = (kind: ExerciseKind, signId: string, eligible: ReadonlySet<string>): Exercise => ({
    kind,
    signId,
    optionIds: pick(signId, eligible, module),
  });
  const everyone = new Set(module.map((s) => s.id));
  const meaningSubjects = withOwnMedia(module, everySign, (s) => s.referenceMedia[0]?.src);
  const pictured = withOwnMedia(module, everySign, pictureOf);
  /** Picture picks need four distinct pictures in the module. */
  const withPictures = pictured.size >= MAX_OPTIONS;
  const promptOf = new Map(prompts.map((p) => [p.signId, p]));
  const prompted = new Set(everySign.filter((s) => promptOf.has(s.id)).map((s) => s.id));
  return {
    withPictures,
    /** "Pick the meaning", for a sign with media of its own. */
    meaning: (s: FslSignItem) => (meaningSubjects.has(s.id) ? choose('PICK_MEANING', s.id, everyone) : undefined),
    /** The sign has a picture of its own to pick (among four distinct pictures in the module). */
    hasPicture: (s: FslSignItem) => withPictures && pictured.has(s.id),
    /** "Pick the picture". */
    picture: (s: FslSignItem) => (withPictures && pictured.has(s.id) ? choose('PICK_SIGN', s.id, pictured) : undefined),
    /** Its daily-life scenario, when it has one. */
    situation: (s: FslSignItem): Exercise | undefined => {
      const prompt = promptOf.get(s.id);
      return prompt && { kind: 'SITUATION', signId: s.id, prompt, optionIds: pick(s.id, prompted, everySign) };
    },
    /** "Sign it" is for camera-scorable signs that also have a picture card pick (used without a camera). */
    signable: (s: FslSignItem) => withPictures && pictured.has(s.id) && isCameraScorable(s),
    signIt: (s: FslSignItem) => choose('SIGN_IT', s.id, pictured),
    /** One "match the pairs" of up to four of the lesson's signs (none with fewer than two). */
    match: (): Exercise[] => {
      const pairIds = shuffle(lesson.filter((s) => !withPictures || pictured.has(s.id)), random)
        .slice(0, MAX_PAIRS)
        .map((s) => s.id);
      return pairIds.length >= 2 ? [{ kind: 'MATCH_PAIRS', leftIds: pairIds, rightIds: shuffle(pairIds, random), withPictures }] : [];
    },
  };
}

/**
 * The screens of a lesson: each new sign introduced in catalog order, then the exercises mixed (see `mix`):
 * "pick the meaning" for every sign with its own media, one "match the pairs" of up to four lesson signs,
 * "pick the picture" when the module has at least four distinct pictures, and a scenario for every sign with
 * one in `prompts`; then, last, "sign it" for up to two signs that allow it (see `lessonKit`).
 * `random` (0 <= r < 1) orders them and their options.
 */
export function buildLessonSteps(
  lesson: readonly FslSignItem[],
  module: readonly FslSignItem[],
  random: () => number,
  everySign: readonly FslSignItem[] = module,
  prompts: readonly SituationalPrompt[] = [],
): LessonStep[] {
  const kit = lessonKit(lesson, module, random, everySign, prompts);
  const order = shuffle(lesson, random); // picking the picture follows the order meanings were asked in
  const meanings = order.flatMap((s) => kit.meaning(s) ?? []);
  const pictures = order.flatMap((s) => kit.picture(s) ?? []);
  const match = kit.match();
  const situations = order.flatMap((s) => kit.situation(s) ?? []);
  const signIts = kit.withPictures ? shuffle(lesson, random).filter(kit.signable).slice(0, MAX_SIGN_IT).map(kit.signIt) : [];
  return [...lesson.map((s): LessonStep => ({ kind: 'INTRO', signId: s.id })), ...mix([meanings, match, pictures, situations]), ...signIts];
}

/**
 * Practice, a learned lesson's second stage (spec 010): no introductions. Each sign once in a recall exercise (its
 * scenario, else its picture pick, else its meaning pick) in a seeded order; then "sign it" from memory for every sign
 * that allows it (Learn has two); then one "match the pairs" to close.
 */
export function buildPracticeSteps(
  lesson: readonly FslSignItem[],
  module: readonly FslSignItem[],
  random: () => number,
  everySign: readonly FslSignItem[] = module,
  prompts: readonly SituationalPrompt[] = [],
): LessonStep[] {
  const kit = lessonKit(lesson, module, random, everySign, prompts);
  const recalls = shuffle(lesson, random).flatMap((s) => kit.situation(s) ?? kit.picture(s) ?? kit.meaning(s) ?? []);
  const signIts = shuffle(lesson.filter(kit.signable), random).map(kit.signIt);
  return [...recalls, ...signIts, ...kit.match()];
}

/** A target pose, normalized; undefined for a sign without a usable one. */
const poseOf = (sign: FslSignItem): NormalizedPose | undefined => {
  try {
    return sign.targetPose && normalizeLandmarks(sign.targetPose.frame, sign.targetPose.handedness);
  } catch {
    return undefined;
  }
};

/**
 * Look-alike options (spec 010, Master): the sign among the three signs of `everySign` with pictures of their own whose
 * target poses score closest to its own (M, N and S for A), in a seeded order. Undefined for a sign without a target pose
 * or without three such signs.
 */
function lookAlikePicker(everySign: readonly FslSignItem[], random: () => number) {
  const pictured = withOwnMedia(everySign, everySign, pictureOf);
  const poses = new Map<string, NormalizedPose>();
  for (const s of everySign) {
    const pose = pictured.has(s.id) ? poseOf(s) : undefined;
    if (pose) poses.set(s.id, pose);
  }
  const similarity = (a: NormalizedPose, b: NormalizedPose) => {
    try {
      return scorePoseSimilarity(a, b).score;
    } catch {
      return 0;
    }
  };
  return (sign: FslSignItem): string[] | undefined => {
    const own = poses.get(sign.id);
    if (!own) return undefined;
    const closest = [...poses]
      .filter(([id]) => id !== sign.id)
      .map(([id, pose]) => ({ id, score: similarity(own, pose) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_OPTIONS - 1)
      .map((c) => c.id);
    return closest.length < MAX_OPTIONS - 1 ? undefined : shuffle([sign.id, ...closest], random);
  };
}

/**
 * Master, a lesson's third stage (spec 010): the challenge, with nothing to lean on (no introductions, no match). Each
 * sign once in a recall exercise (its scenario, else its picture pick, else its meaning pick), then "sign it" from memory
 * for every sign that allows it; picture picks and the card picks behind "sign it" offer look-alikes (see
 * `lookAlikePicker`).
 */
export function buildMasterSteps(
  lesson: readonly FslSignItem[],
  module: readonly FslSignItem[],
  random: () => number,
  everySign: readonly FslSignItem[] = module,
  prompts: readonly SituationalPrompt[] = [],
): LessonStep[] {
  const kit = lessonKit(lesson, module, random, everySign, prompts);
  const lookAlikes = lookAlikePicker(everySign, random);
  const alike = (kind: 'PICK_SIGN' | 'SIGN_IT', s: FslSignItem): Exercise => {
    const optionIds = lookAlikes(s);
    return optionIds ? { kind, signId: s.id, optionIds } : kind === 'SIGN_IT' ? kit.signIt(s) : kit.picture(s)!;
  };
  const recalls = shuffle(lesson, random).flatMap((s) => kit.situation(s) ?? (kit.hasPicture(s) ? alike('PICK_SIGN', s) : kit.meaning(s)) ?? []);
  const signIts = shuffle(lesson.filter(kit.signable), random).map((s) => alike('SIGN_IT', s));
  return [...recalls, ...signIts];
}

/**
 * A module quiz: up to eight signs of `pool` (the lessons done so far), each asked once, in a seeded order. Each
 * question takes the least-used type the sign allows so far (ties in a seeded order): its scenario, its picture
 * (with four distinct pictures in the module), or its own media's meaning. A sign allowing none is left out.
 * Options: pool signs first, then the module (scenarios: any sign with one).
 */
export function buildQuizQuestions(
  pool: readonly FslSignItem[],
  module: readonly FslSignItem[],
  random: () => number,
  everySign: readonly FslSignItem[] = module,
  prompts: readonly SituationalPrompt[] = [],
  size = QUIZ_SIZE,
): LessonStep[] {
  const pick = optionPicker(new Set(pool.map((s) => s.id)), random);
  const everyone = new Set(module.map((s) => s.id));
  const meaningSubjects = withOwnMedia(module, everySign, (s) => s.referenceMedia[0]?.src);
  const pictured = withOwnMedia(module, everySign, pictureOf);
  const withPictures = pictured.size >= MAX_OPTIONS;
  const promptOf = new Map(prompts.map((p) => [p.signId, p]));
  const prompted = new Set(everySign.filter((s) => promptOf.has(s.id)).map((s) => s.id));
  const kindsFor = (sign: FslSignItem) =>
    [
      promptOf.has(sign.id) && 'SITUATION',
      withPictures && pictured.has(sign.id) && 'PICK_SIGN',
      meaningSubjects.has(sign.id) && 'PICK_MEANING',
    ].filter((k): k is 'SITUATION' | 'PICK_SIGN' | 'PICK_MEANING' => Boolean(k));
  const used = new Map<string, number>();
  return shuffle(
    pool.filter((sign) => kindsFor(sign).length > 0),
    random,
  )
    .slice(0, size)
    .map((sign): LessonStep => {
      const prompt = promptOf.get(sign.id);
      const allowed = shuffle(kindsFor(sign), random);
      const kind = allowed.reduce((best, k) => ((used.get(k) ?? 0) < (used.get(best) ?? 0) ? k : best));
      used.set(kind, (used.get(kind) ?? 0) + 1);
      if (kind === 'SITUATION') return { kind, signId: sign.id, prompt: prompt!, optionIds: pick(sign.id, prompted, everySign) };
      return { kind, signId: sign.id, optionIds: pick(sign.id, kind === 'PICK_SIGN' ? pictured : everyone, module) };
    });
}

/** The camera can score this sign: a held pose or a calibrated movement (not a self-check video). */
export const isCameraScorable = (sign: FslSignItem | undefined): boolean => sign !== undefined && sign.scoringMode !== 'SELF_CHECK_VIDEO';

/**
 * Up to `count` "sign it" steps for the camera-scorable signs of `module` (a held pose or a calibrated movement), in a
 * seeded order; each keeps four options from the module for a no-camera card pick.
 */
export function buildSignItSteps(module: readonly FslSignItem[], random: () => number, count: number): LessonStep[] {
  const pick = optionPicker(new Set(), random);
  const everyone = new Set(module.map((s) => s.id));
  return shuffle(
    module.filter(isCameraScorable),
    random,
  )
    .slice(0, count)
    .map((s): LessonStep => ({ kind: 'SIGN_IT', signId: s.id, optionIds: pick(s.id, everyone, module) }));
}

/**
 * A bonus round: one "spell it" step per word, in a seeded order, skipping words with a letter missing from
 * `letters` (the alphabet signs taught so far, matched by gloss). Tiles: each of the word's letters once, plus
 * up to three other taught letters, shuffled.
 */
export function buildSpellSteps(words: readonly string[], letters: readonly FslSignItem[], random: () => number): LessonStep[] {
  const byGloss = new Map(letters.map((s) => [s.fslGloss, s.id]));
  return shuffle(words, random).flatMap((word): LessonStep[] => {
    const letterIds = [...word].map((l) => byGloss.get(l));
    if (letterIds.some((id) => id === undefined)) return [];
    const own = new Set(letterIds as string[]);
    const others = shuffle(letters.filter((s) => !own.has(s.id)), random).slice(0, SPELL_DISTRACTORS).map((s) => s.id);
    return [{ kind: 'SPELL_WORD', word, letterIds: letterIds as string[], tileIds: shuffle([...own, ...others], random) }];
  });
}

/** True when `letterId` is the next letter of a word with `spelled` letters already spelled. */
export const checkLetter = (step: Extract<LessonStep, { kind: 'SPELL_WORD' }>, spelled: number, letterId: string): boolean =>
  step.letterIds[spelled] === letterId;

/** True only when `answerId` is the sign an exercise answered by sign id asks about. */
export const checkAnswer = (step: LessonStep, answerId: string): boolean =>
  'optionIds' in step && step.signId === answerId;

/** A missed exercise asked again at the end of the lesson, with its options (or both match columns) reshuffled. */
export function retryStep(step: LessonStep, random: () => number): LessonStep {
  if (step.kind === 'MATCH_PAIRS') return { ...step, leftIds: shuffle(step.leftIds, random), rightIds: shuffle(step.rightIds, random) };
  if ('optionIds' in step) return { ...step, optionIds: shuffle(step.optionIds, random) };
  if (step.kind === 'SPELL_WORD') return { ...step, tileIds: shuffle(step.tileIds, random) };
  return step;
}
