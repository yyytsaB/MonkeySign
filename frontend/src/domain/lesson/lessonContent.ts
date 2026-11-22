/** A daily-life scenario that the learner answers with one sign, in both mascot tones (DRAFT copy). */
export interface SituationalPrompt {
  signId: string;
  /** True while the team has not edited the copy yet. */
  draft: boolean;
  pinoy: string;
  classroom: string;
}

/** Words to fingerspell in a module's bonus round: modern slang that usually has no sign (DRAFT list). */
export interface SpellWordList {
  moduleSlug: string;
  draft: boolean;
  words: readonly string[];
}

/** Extra Speedrun words (DRAFT), used with every bonus-round word. Optional in the raw content. */
export interface SpeedrunWordList {
  draft: boolean;
  words: readonly string[];
}

export interface LessonContent {
  situations: readonly SituationalPrompt[];
  spellWords: readonly SpellWordList[];
  speedrunWords: SpeedrunWordList | null;
}

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// At least two capital letters, none twice in a row: the camera hold check cannot tell "AA" from one long "A".
const SPELLABLE = /^(?!.*(.)\1)[A-Z]{2,}$/;

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const fail = (path: string): never => {
  throw new Error(`INVALID_LESSON_CONTENT: ${path}`);
};
const listAt = (v: unknown, path: string): unknown[] => (Array.isArray(v) ? v : fail(path));
const recordAt = (v: unknown, path: string): Rec => (isRecord(v) ? v : fail(path));

/** Checks raw lesson content (situational prompts and bonus word lists); throws naming the first bad field. */
export function validateLessonContent(raw: unknown): LessonContent {
  const root = recordAt(raw, 'root');
  const signIds = new Set<string>();
  listAt(root.situations, 'situations').forEach((item, i) => {
    const p = recordAt(item, `situations[${i}]`);
    if (typeof p.signId !== 'string' || !KEBAB.test(p.signId) || signIds.has(p.signId)) fail(`situations[${i}].signId`);
    signIds.add(p.signId as string);
    if (typeof p.draft !== 'boolean') fail(`situations[${i}].draft`);
    if (!isText(p.pinoy)) fail(`situations[${i}].pinoy`);
    if (!isText(p.classroom)) fail(`situations[${i}].classroom`);
  });
  const checkWords = (words: unknown, path: string) => {
    const seen = new Set<string>();
    listAt(words, path).forEach((word, j) => {
      if (typeof word !== 'string' || !SPELLABLE.test(word) || seen.has(word)) fail(`${path}[${j}]`);
      seen.add(word as string);
    });
  };
  listAt(root.spellWords, 'spellWords').forEach((item, i) => {
    const list = recordAt(item, `spellWords[${i}]`);
    if (!isText(list.moduleSlug)) fail(`spellWords[${i}].moduleSlug`);
    if (typeof list.draft !== 'boolean') fail(`spellWords[${i}].draft`);
    checkWords(list.words, `spellWords[${i}].words`);
  });
  if (root.speedrunWords !== undefined) {
    const list = recordAt(root.speedrunWords, 'speedrunWords');
    if (typeof list.draft !== 'boolean') fail('speedrunWords.draft');
    checkWords(list.words, 'speedrunWords.words');
  }
  return { ...(raw as LessonContent), speedrunWords: (root.speedrunWords as SpeedrunWordList | undefined) ?? null };
}
