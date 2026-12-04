import { describe, expect, it } from 'vitest';
import { createEvaluationService } from './evaluationService';
import catalogJson from '../../content/fsl.json';
import evaluationJson from '../../content/evaluation.json';
import { createCatalogService } from '../catalog/catalogService';

const setup = () =>
  createEvaluationService(createCatalogService({ readRawCatalog: () => catalogJson }), { readRawEvaluationContent: () => evaluationJson }, () => '2026-11-24');

describe('evaluation service', () => {
  it('offers ten items with their sign and four fixed options, the participant codes and the ten SUS statements', () => {
    const evaluation = setup().loadEvaluation();
    expect(evaluation.status).toBe('REVIEWED');
    expect(evaluation.participants).toEqual(['P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08']);
    expect(evaluation.items).toHaveLength(10);
    expect(evaluation.items[0].sign.id).toBe('alphabet-a');
    expect(evaluation.items[0].options.map((o) => o.id)).toEqual(['alphabet-s', 'alphabet-a', 'alphabet-e', 'alphabet-t']);
    expect(evaluation.sus.statements).toHaveLength(10);
    expect(setup().loadEvaluation().items.map((i) => i.options.map((o) => o.id))).toEqual(evaluation.items.map((i) => i.options.map((o) => o.id))); // the same order every time
  });

  it('exports the saved parts in one CSV named for the participant and the day, Pre then Post then SUS', () => {
    const service = setup();
    const { items } = service.loadEvaluation();
    const picks = (right: boolean) => Object.fromEntries(items.map((i) => [i.sign.id, right ? i.sign.id : i.options.find((o) => o.id !== i.sign.id)!.id]));
    const { filename, text } = service.exportCsv({ participant: 'P03', pre: picks(false), post: picks(true), sus: [4, 2, 5, 1, 3, 3, 4, 2, 5, 1] });
    expect(filename).toBe('monkeysign-evaluation-P03-2026-11-24.csv');
    const lines = text.split('\r\n');
    expect(lines[0]).toBe('participant,stage,item,answer,score');
    expect(lines[1]).toMatch(/^P03,PRE,alphabet-a,[a-z-]+,0$/);
    expect(lines[10]).toMatch(/^P03,PRE,no,[a-z-]+,0$/);
    expect(lines[11]).toBe('P03,POST,alphabet-a,alphabet-a,1');
    expect(lines[20]).toBe('P03,POST,no,no,1');
    expect(lines[21]).toBe('P03,SUS,sus-1,4,3');
    expect(lines[31]).toBe('P03,SUS,sus-score,80,80');
    expect(lines).toHaveLength(33); // header + 10 + 10 + 11, then the empty piece after the final CRLF
  });

  it('exports only the parts that were saved, and refuses an empty session or a code outside P01 to P08', () => {
    const service = setup();
    const { text } = service.exportCsv({ participant: 'P01', sus: Array(10).fill(3) });
    expect(text.split('\r\n').filter(Boolean)).toHaveLength(12);
    expect(() => service.exportCsv({ participant: 'P01' })).toThrow('NOTHING_TO_EXPORT');
    expect(() => service.exportCsv({ participant: 'Maria', sus: Array(10).fill(3) })).toThrow('INVALID_EVALUATION_ROW');
  });
});
