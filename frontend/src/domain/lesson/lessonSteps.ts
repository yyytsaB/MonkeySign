import type { FslSignItem } from '../content/catalog.types';

/** Multiple-choice exercises: see the sign and pick its meaning, or read the meaning and pick its picture. */
export type ExerciseKind = 'PICK_MEANING' | 'PICK_SIGN';

/** One screen of a lesson: a new sign's introduction, or a choice between sign ids (one of them `signId`). */
export type LessonStep = { kind: 'INTRO'; signId: string } | { kind: ExerciseKind; signId: string; optionIds: readonly string[] };

const MAX_OPTIONS = 4;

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
 * The screens of a lesson: each new sign introduced in catalog order, then "pick the meaning" for every
 * sign with its own media, then "pick the picture" when the module has at least four distinct pictures.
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
  const choose = (kind: ExerciseKind, signId: string, eligible: ReadonlySet<string>): LessonStep => {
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
  const steps: LessonStep[] = lesson.map((s) => ({ kind: 'INTRO', signId: s.id }));
  for (const s of shuffle(lesson, random)) if (meaningSubjects.has(s.id)) steps.push(choose('PICK_MEANING', s.id, everyone));
  if (pictured.size >= MAX_OPTIONS) {
    for (const s of shuffle(lesson, random)) if (pictured.has(s.id)) steps.push(choose('PICK_SIGN', s.id, pictured));
  }
  return steps;
}

/** True only when `answerId` is the sign an exercise asks about. */
export const checkAnswer = (step: LessonStep, answerId: string): boolean => step.kind !== 'INTRO' && step.signId === answerId;
