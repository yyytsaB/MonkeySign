/** One Pre/Post-Test question: "What does this sign mean?" with four fixed options (sign ids), one of them right. */
export interface EvaluationItem {
  signId: string;
  /** The same four options in the same order every time, so Pre and Post can be compared. */
  options: readonly string[];
}

/** The evaluation content (DRAFT: the team may swap signs without code changes). */
export interface EvaluationContent {
  status: 'DRAFT' | 'REVIEWED';
  note: string;
  items: readonly EvaluationItem[];
  sus: { attribution: string; statements: readonly string[] };
}

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const fail = (path: string): never => {
  throw new Error(`INVALID_EVALUATION_CONTENT: ${path}`);
};

/** Checks raw evaluation content against the catalog's sign ids; throws naming the first bad field. */
export function validateEvaluationContent(raw: unknown, knownSignIds: ReadonlySet<string>): EvaluationContent {
  if (!isRecord(raw)) return fail('root');
  if (raw.status !== 'DRAFT' && raw.status !== 'REVIEWED') fail('status');
  if (!isText(raw.note)) fail('note');
  if (!Array.isArray(raw.items) || raw.items.length === 0) fail('items');
  const seen = new Set<string>();
  (raw.items as unknown[]).forEach((entry, i) => {
    const item = isRecord(entry) ? entry : fail(`items[${i}]`);
    const signId = item.signId;
    if (typeof signId !== 'string' || !KEBAB.test(signId) || !knownSignIds.has(signId) || seen.has(signId)) fail(`items[${i}].signId`);
    seen.add(signId as string);
    const options = item.options;
    if (!Array.isArray(options) || options.length !== 4 || new Set(options).size !== 4 || !options.includes(signId)) fail(`items[${i}].options`);
    (options as unknown[]).forEach((id, j) => {
      if (typeof id !== 'string' || !knownSignIds.has(id)) fail(`items[${i}].options[${j}]`);
    });
  });
  const sus = isRecord(raw.sus) ? raw.sus : fail('sus');
  if (!isText(sus.attribution)) fail('sus.attribution');
  if (!Array.isArray(sus.statements) || sus.statements.length !== 10 || !sus.statements.every(isText)) fail('sus.statements');
  return raw as unknown as EvaluationContent;
}
