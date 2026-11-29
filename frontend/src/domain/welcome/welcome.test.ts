import { describe, expect, it } from 'vitest';
import { parseWelcome, serializeWelcome, welcomeLine } from './welcome';

describe('welcome answers', () => {
  it('round-trips the two optional answers and nothing else', () => {
    const raw = serializeWelcome({ motivation: 'FAMILY', experience: 'BEGINNER' });
    expect(JSON.parse(raw)).toEqual({ v: 1, motivation: 'FAMILY', experience: 'BEGINNER' });
    expect(parseWelcome(raw)).toEqual({ motivation: 'FAMILY', experience: 'BEGINNER' });
    expect(parseWelcome(serializeWelcome({ motivation: null, experience: null }))).toEqual({ motivation: null, experience: null });
  });

  it('means "not welcomed yet" when nothing or something broken is stored', () => {
    expect(parseWelcome(null)).toBeNull();
    expect(parseWelcome('{oops')).toBeNull();
    expect(parseWelcome('{"v":2}')).toBeNull();
  });

  it('drops unknown answers and extra fields (no free text is ever kept)', () => {
    expect(parseWelcome('{"v":1,"motivation":"Juan","experience":"ASL","name":"Juan"}')).toEqual({ motivation: null, experience: null });
  });

  it('words the home banner from the answers', () => {
    expect(welcomeLine({ motivation: null, experience: null })).toBe('Pick up your next FSL lesson or sharpen your fingerspelling today.');
    expect(welcomeLine({ motivation: 'FAMILY', experience: null })).toBe('Every sign brings you closer to family and friends. Pick up your next lesson.');
    expect(welcomeLine({ motivation: null, experience: 'BEGINNER' })).toBe('Start with the FSL alphabet: one hand shape at a time.');
  });
});
