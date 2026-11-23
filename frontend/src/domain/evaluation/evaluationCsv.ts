import type { EvaluationContent } from './evaluationContent';
import { susItemScores, susScore } from './sus';

/** The evaluator picks one of these codes; no name is ever typed or stored. */
export const PARTICIPANTS = ['P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08'] as const;
export type ParticipantCode = (typeof PARTICIPANTS)[number];
export type EvaluationStage = 'PRE' | 'POST' | 'SUS';

/** One CSV row. Every value comes from a fixed list, a sign id or a number, so no cell can hold free text. */
export interface EvaluationRow {
  participant: string;
  stage: EvaluationStage;
  item: string;
  answer: string | number;
  score: number;
}

const HEADER = 'participant,stage,item,answer,score';
const STAGES: readonly string[] = ['PRE', 'POST', 'SUS'];
// Letters and digits joined by single hyphens: never starts with = + - @, never holds a comma, quote or line break.
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function checked(row: EvaluationRow): EvaluationRow {
  const answerOk = typeof row.answer === 'number' ? isCount(row.answer) : typeof row.answer === 'string' && ID.test(row.answer);
  const valid =
    (PARTICIPANTS as readonly string[]).includes(row.participant) &&
    STAGES.includes(row.stage) &&
    typeof row.item === 'string' &&
    ID.test(row.item) &&
    answerOk &&
    isCount(row.score);
  if (!valid) throw new Error('INVALID_EVALUATION_ROW');
  return row;
}

/** The CSV text: a header row, then one row per answer, CRLF line endings so Excel opens it cleanly. */
export const buildEvaluationCsv = (rows: readonly EvaluationRow[]): string =>
  [HEADER, ...rows.map((r) => {
    const row = checked(r);
    return [row.participant, row.stage, row.item, row.answer, row.score].join(',');
  })].join('\r\n') + '\r\n';

/** Pre or Post-Test rows, in the content's order: the chosen sign, scored 1 when right and 0 when wrong. */
export function testRows(
  participant: string,
  stage: 'PRE' | 'POST',
  content: EvaluationContent,
  picks: Readonly<Record<string, string>>,
): EvaluationRow[] {
  return content.items.map((item) => {
    const pick = picks[item.signId];
    if (pick === undefined || !item.options.includes(pick)) throw new Error('INVALID_EVALUATION_ANSWER');
    return { participant, stage, item: item.signId, answer: pick, score: pick === item.signId ? 1 : 0 };
  });
}

/** The ten SUS answers (1 to 5) with their 0 to 4 points, then one row with the 0 to 100 score. */
export function susRows(participant: string, answers: readonly number[]): EvaluationRow[] {
  const points = susItemScores(answers);
  const total = susScore(answers);
  return [
    ...answers.map((answer, i) => ({ participant, stage: 'SUS' as const, item: `sus-${i + 1}`, answer, score: points[i] })),
    { participant, stage: 'SUS', item: 'sus-score', answer: total, score: total },
  ];
}
