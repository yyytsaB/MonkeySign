import type { FslSignItem } from '../../domain/content/catalog.types';

/** One Pre/Post-Test question: the sign shown, and its four options in the same fixed order every time. */
export interface EvaluationQuestion {
  sign: FslSignItem;
  options: readonly FslSignItem[];
}

/** What the evaluation page shows (DRAFT content: the team may change the signs). */
export interface EvaluationSetup {
  status: 'DRAFT' | 'REVIEWED';
  note: string;
  /** The only codes an evaluator can pick (P01 to P08): no name is ever typed. */
  participants: readonly string[];
  items: readonly EvaluationQuestion[];
  sus: { attribution: string; statements: readonly string[] };
}

/** One participant's answers, held in memory by the page until exported. Pre/Post map sign id -> chosen sign id. */
export interface EvaluationSession {
  participant: string;
  pre?: Readonly<Record<string, string>>;
  post?: Readonly<Record<string, string>>;
  /** Ten answers, 1 (strongly disagree) to 5 (strongly agree). */
  sus?: readonly number[];
}

/** Driving port for the unlinked evaluation page. Nothing is stored or sent anywhere. */
export interface EvaluationPort {
  loadEvaluation(): EvaluationSetup;
  /** The CSV text and a file name like monkeysign-evaluation-P03-2026-11-24.csv. Throws NOTHING_TO_EXPORT for an empty session. */
  exportCsv(session: EvaluationSession): { filename: string; text: string };
}
