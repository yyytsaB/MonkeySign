import { describe, expect, it } from 'vitest';
import { buildEvaluationCsv, PARTICIPANTS, susRows, testRows, type EvaluationRow } from './evaluationCsv';
import type { EvaluationContent } from './evaluationContent';

const content: EvaluationContent = {
  status: 'DRAFT',
  note: 'test',
  items: [
    { signId: 'alphabet-a', options: ['alphabet-s', 'alphabet-a', 'alphabet-e', 'alphabet-t'] },
    { signId: 'hello', options: ['yes', 'no', 'hello', 'thank-you'] },
  ],
  sus: { attribution: 'test', statements: Array.from({ length: 10 }, (_, i) => `statement ${i + 1}`) },
};

describe('evaluation CSV', () => {
  it('has the header, then one row per answer, with CRLF line endings and no other columns', () => {
    const rows: EvaluationRow[] = [{ participant: 'P03', stage: 'PRE', item: 'hello', answer: 'yes', score: 0 }];
    expect(buildEvaluationCsv(rows)).toBe('participant,stage,item,answer,score\r\nP03,PRE,hello,yes,0\r\n');
    expect(buildEvaluationCsv([])).toBe('participant,stage,item,answer,score\r\n');
  });

  it('scores a pre or post test right (1) or wrong (0), keeping the chosen sign', () => {
    const rows = testRows('P01', 'POST', content, { 'alphabet-a': 'alphabet-a', hello: 'no' });
    expect(rows).toEqual([
      { participant: 'P01', stage: 'POST', item: 'alphabet-a', answer: 'alphabet-a', score: 1 },
      { participant: 'P01', stage: 'POST', item: 'hello', answer: 'no', score: 0 },
    ]);
  });

  it('refuses a test row for a missing item, or for an answer that was not offered', () => {
    expect(() => testRows('P01', 'PRE', content, { 'alphabet-a': 'alphabet-a' })).toThrow('INVALID_EVALUATION_ANSWER');
    expect(() => testRows('P01', 'PRE', content, { 'alphabet-a': 'alphabet-z', hello: 'hello' })).toThrow('INVALID_EVALUATION_ANSWER');
  });

  it('writes the ten SUS answers with their 0–4 points, then the 0–100 score', () => {
    const rows = susRows('P08', [4, 2, 5, 1, 3, 3, 4, 2, 5, 1]);
    expect(rows).toHaveLength(11);
    expect(rows[0]).toEqual({ participant: 'P08', stage: 'SUS', item: 'sus-1', answer: 4, score: 3 });
    expect(rows[9]).toEqual({ participant: 'P08', stage: 'SUS', item: 'sus-10', answer: 1, score: 4 });
    expect(rows[10]).toEqual({ participant: 'P08', stage: 'SUS', item: 'sus-score', answer: 80, score: 80 });
  });

  it('only allows the participant codes P01 to P08', () => {
    expect(PARTICIPANTS).toEqual(['P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08']);
    for (const bad of ['P00', 'P09', 'p01', 'P1', 'Ana', '', '=P01']) {
      expect(() => buildEvaluationCsv([{ participant: bad, stage: 'PRE', item: 'hello', answer: 'yes', score: 0 }]), bad).toThrow('INVALID_EVALUATION_ROW');
    }
  });

  it('refuses a stage, item, answer or score outside the fixed shapes (no free text, no formulas)', () => {
    const ok: EvaluationRow = { participant: 'P01', stage: 'PRE', item: 'hello', answer: 'yes', score: 1 };
    const bad: Partial<EvaluationRow>[] = [
      { stage: 'MID' as never },
      { item: '=HYPERLINK("x")' },
      { item: 'a,b' },
      { item: '' },
      { answer: '+1' },
      { answer: '-1' },
      { answer: '@sum' },
      { answer: 'Maria Santos' },
      { answer: 'yes\r\nP02' },
      { answer: -1 },
      { score: -1 },
      { score: Number.NaN },
    ];
    for (const change of bad) expect(() => buildEvaluationCsv([{ ...ok, ...change }]), JSON.stringify(change)).toThrow('INVALID_EVALUATION_ROW');
  });

  it('can never start a cell with = + - or @ (spreadsheet formula characters), whatever the answers', () => {
    const all: EvaluationRow[] = [];
    for (const participant of PARTICIPANTS) {
      all.push(...testRows(participant, 'PRE', content, { 'alphabet-a': 'alphabet-s', hello: 'thank-you' }));
      all.push(...testRows(participant, 'POST', content, { 'alphabet-a': 'alphabet-a', hello: 'hello' }));
      for (const answers of [Array(10).fill(1), Array(10).fill(5), [1, 5, 1, 5, 1, 5, 1, 5, 1, 5], [3, 3, 4, 2, 2, 4, 5, 1, 3, 2]]) all.push(...susRows(participant, answers));
    }
    const lines = buildEvaluationCsv(all).split('\r\n').filter(Boolean);
    expect(lines).toHaveLength(1 + all.length);
    for (const line of lines) {
      const cells = line.split(',');
      expect(cells).toHaveLength(5);
      for (const cell of cells) expect(cell, line).toMatch(/^[A-Za-z0-9]/);
    }
  });
});
