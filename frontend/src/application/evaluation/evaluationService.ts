import type { FslSignItem } from '../../domain/content/catalog.types';
import { buildEvaluationCsv, PARTICIPANTS, susRows, testRows, type EvaluationRow } from '../../domain/evaluation/evaluationCsv';
import { validateEvaluationContent } from '../../domain/evaluation/evaluationContent';
import type { CatalogQueryPort } from '../../ports/inbound/catalogQueryPort';
import type { EvaluationPort } from '../../ports/inbound/evaluationPort';
import type { EvaluationContentRepositoryPort } from '../../ports/outbound/evaluationContentRepositoryPort';

/** `today` is the device's local date as yyyy-mm-dd (injected: the file name carries it, nothing else does). */
export function createEvaluationService(
  catalog: CatalogQueryPort,
  content: EvaluationContentRepositoryPort,
  today: () => string,
): EvaluationPort {
  const signs = () => new Map<string, FslSignItem>(catalog.loadFslCatalog().modules.flatMap((m) => m.signs).map((s) => [s.id, s]));
  const load = () => validateEvaluationContent(content.readRawEvaluationContent(), new Set(signs().keys()));

  return {
    loadEvaluation() {
      const raw = load();
      const byId = signs();
      return {
        status: raw.status,
        note: raw.note,
        participants: PARTICIPANTS,
        items: raw.items.map((item) => ({
          sign: byId.get(item.signId)!,
          options: item.options.map((id) => byId.get(id)!),
        })),
        sus: raw.sus,
      };
    },
    exportCsv(session) {
      const raw = load();
      const rows: EvaluationRow[] = [
        ...(session.pre ? testRows(session.participant, 'PRE', raw, session.pre) : []),
        ...(session.post ? testRows(session.participant, 'POST', raw, session.post) : []),
        ...(session.sus ? susRows(session.participant, session.sus) : []),
      ];
      if (rows.length === 0) throw new Error('NOTHING_TO_EXPORT');
      return { filename: `monkeysign-evaluation-${session.participant}-${today()}.csv`, text: buildEvaluationCsv(rows) };
    },
  };
}
