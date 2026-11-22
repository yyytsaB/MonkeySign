import { describe, expect, it } from 'vitest';
import { validateLessonContent } from './lessonContent';

// SYNTHETIC_TEST_ONLY: the smallest valid lesson content.
const valid = () => ({
  situations: [{ signId: 'thank-you', draft: true, pinoy: 'Nanlibre kaklase mo.', classroom: 'A classmate treats you. Thank them.' }],
  spellWords: [{ moduleSlug: 'alphabet-a-m', draft: true, words: ['KILIG', 'EME'] }],
});

describe('validateLessonContent', () => {
  it('returns valid content, with no Speedrun word list when there is none', () => {
    expect(validateLessonContent(valid())).toEqual({ ...valid(), speedrunWords: null });
  });

  it('accepts a Speedrun word list and checks its words like bonus words', () => {
    const speedrunWords = { draft: true, words: ['KAPE', 'TAHO'] };
    expect(validateLessonContent({ ...valid(), speedrunWords }).speedrunWords).toEqual(speedrunWords);
    expect(() => validateLessonContent({ ...valid(), speedrunWords: { draft: true, words: ['BOOK'] } })).toThrow(
      'INVALID_LESSON_CONTENT: speedrunWords.words[0]',
    );
    expect(() => validateLessonContent({ ...valid(), speedrunWords: { words: [] } })).toThrow('INVALID_LESSON_CONTENT: speedrunWords.draft');
  });

  it.each([
    ['not an object', () => null, 'root'],
    ['missing situations', () => ({ ...valid(), situations: undefined }), 'situations'],
    ['a blank Pinoy line', () => ({ ...valid(), situations: [{ ...valid().situations[0], pinoy: ' ' }] }), 'situations[0].pinoy'],
    ['a missing Classroom line', () => ({ ...valid(), situations: [{ ...valid().situations[0], classroom: undefined }] }), 'situations[0].classroom'],
    ['a draft flag that is not boolean', () => ({ ...valid(), situations: [{ ...valid().situations[0], draft: 'yes' }] }), 'situations[0].draft'],
    ['a sign id that is not kebab case', () => ({ ...valid(), situations: [{ ...valid().situations[0], signId: 'Thank You' }] }), 'situations[0].signId'],
    ['two scenarios for one sign', () => ({ ...valid(), situations: [valid().situations[0], valid().situations[0]] }), 'situations[1].signId'],
    ['a word list without a module', () => ({ ...valid(), spellWords: [{ ...valid().spellWords[0], moduleSlug: '' }] }), 'spellWords[0].moduleSlug'],
    ['a word with lowercase or spaces', () => ({ ...valid(), spellWords: [{ ...valid().spellWords[0], words: ['Sana ol'] }] }), 'spellWords[0].words[0]'],
    ['a one-letter word', () => ({ ...valid(), spellWords: [{ ...valid().spellWords[0], words: ['A'] }] }), 'spellWords[0].words[0]'],
    // The camera hold check cannot tell a letter signed twice in a row apart from one long hold.
    ['a letter twice in a row', () => ({ ...valid(), spellWords: [{ ...valid().spellWords[0], words: ['EME', 'KUYAA'] }] }), 'spellWords[0].words[1]'],
    ['a repeated word', () => ({ ...valid(), spellWords: [{ ...valid().spellWords[0], words: ['EME', 'EME'] }] }), 'spellWords[0].words[1]'],
  ])('rejects %s', (_, content, path) => {
    expect(() => validateLessonContent(content())).toThrow(`INVALID_LESSON_CONTENT: ${path}`);
  });
});
