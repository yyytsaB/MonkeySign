import { describe, expect, it } from 'vitest';
import { validateEvaluationContent } from './evaluationContent';

const known = new Set(['alphabet-a', 'alphabet-e', 'alphabet-s', 'alphabet-t', 'hello', 'yes']);
const statements = Array.from({ length: 10 }, (_, i) => `statement ${i + 1}`);
const valid = () => ({
  status: 'DRAFT',
  note: 'The team may change these signs.',
  items: [
    { signId: 'alphabet-a', options: ['alphabet-s', 'alphabet-a', 'alphabet-e', 'alphabet-t'] },
    { signId: 'hello', options: ['yes', 'alphabet-a', 'hello', 'alphabet-e'] },
  ],
  sus: { attribution: 'Brooke (1996)', statements },
});

describe('validateEvaluationContent', () => {
  it('accepts a draft list whose signs all exist, with four fixed options each', () => {
    const content = validateEvaluationContent(valid(), known);
    expect(content.status).toBe('DRAFT');
    expect(content.items.map((i) => i.signId)).toEqual(['alphabet-a', 'hello']);
    expect(content.items[0].options).toEqual(['alphabet-s', 'alphabet-a', 'alphabet-e', 'alphabet-t']); // the order is kept
    expect(content.sus.statements).toHaveLength(10);
  });

  it('names an unknown sign id (in an item or in its options)', () => {
    const a = valid();
    a.items[0].signId = 'alphabet-ñ';
    expect(() => validateEvaluationContent(a, known)).toThrow('INVALID_EVALUATION_CONTENT: items[0].signId');
    const b = valid();
    b.items[1].options[3] = 'nope';
    expect(() => validateEvaluationContent(b, known)).toThrow('INVALID_EVALUATION_CONTENT: items[1].options[3]');
  });

  it('needs four different options that include the answer', () => {
    const a = valid();
    a.items[0].options = ['alphabet-s', 'alphabet-e', 'alphabet-t', 'hello'];
    expect(() => validateEvaluationContent(a, known)).toThrow('INVALID_EVALUATION_CONTENT: items[0].options');
    const b = valid();
    b.items[0].options = ['alphabet-a', 'alphabet-a', 'alphabet-e', 'alphabet-t'];
    expect(() => validateEvaluationContent(b, known)).toThrow('INVALID_EVALUATION_CONTENT: items[0].options');
    const c = valid();
    c.items[0].options = ['alphabet-a', 'alphabet-e', 'alphabet-t'];
    expect(() => validateEvaluationContent(c, known)).toThrow('INVALID_EVALUATION_CONTENT: items[0].options');
  });

  it('refuses a repeated item, an empty list, a bad status, or not exactly ten SUS statements', () => {
    const a = valid();
    a.items[1] = a.items[0];
    expect(() => validateEvaluationContent(a, known)).toThrow('INVALID_EVALUATION_CONTENT: items[1].signId');
    expect(() => validateEvaluationContent({ ...valid(), items: [] }, known)).toThrow('INVALID_EVALUATION_CONTENT: items');
    expect(() => validateEvaluationContent({ ...valid(), status: 'FINAL' }, known)).toThrow('INVALID_EVALUATION_CONTENT: status');
    expect(() => validateEvaluationContent({ ...valid(), sus: { attribution: 'x', statements: statements.slice(1) } }, known)).toThrow('INVALID_EVALUATION_CONTENT: sus.statements');
    expect(() => validateEvaluationContent({ ...valid(), sus: { attribution: '', statements } }, known)).toThrow('INVALID_EVALUATION_CONTENT: sus.attribution');
    expect(() => validateEvaluationContent('nope', known)).toThrow('INVALID_EVALUATION_CONTENT: root');
  });
});
