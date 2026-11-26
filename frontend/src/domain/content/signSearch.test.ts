import { describe, expect, it } from 'vitest';
import catalogJson from '../../content/fsl.json';
import type { FslCatalog } from './catalog.types';
import { searchSigns } from './signSearch';

const { modules } = catalogJson as unknown as FslCatalog;
const ids = (query: string, moduleSlug?: string) => searchSigns(modules, query, moduleSlug).map((m) => m.sign.id);

describe('searchSigns (Sign Dictionary)', () => {
  it('an empty search lists every sign in catalog order, each with its module', () => {
    const all = searchSigns(modules, '   ');
    expect(all).toHaveLength(36);
    expect(all[0]).toMatchObject({ moduleSlug: 'alphabet-a-m', sign: { id: 'alphabet-a' } });
    expect(all.at(-1)).toMatchObject({ moduleSlug: 'common-phrases', sign: { id: 'understand' } });
  });

  it('finds a sign by its Filipino meaning, English meaning or FSL gloss, ignoring case', () => {
    expect(ids('salamat')).toEqual(['thank-you']);
    expect(ids('THANK')).toEqual(['thank-you']);
    expect(ids('thank you')).toEqual(['thank-you']); // the gloss THANK-YOU reads as two words
    expect(ids('umaga')).toEqual(['good-morning']);
  });

  it('matches from the start of a word, so a short word does not match inside others', () => {
    expect(ids('oo')).toEqual(['yes']); // not gOOd morning or gOOdbye
    expect(ids('letter n')).toEqual(['alphabet-n']);
  });

  it('ignores accents in the search', () => {
    expect(ids('pasénsya')).toEqual(['sorry']);
  });

  it('a one-letter search finds that letter only', () => {
    expect(ids('n')).toEqual(['alphabet-n']);
    expect(ids(' A ')).toEqual(['alphabet-a']);
  });

  it('narrows to one module; an unknown module or no match lists nothing', () => {
    expect(ids('', 'common-phrases')).toEqual(['thank-you', 'sorry', 'yes', 'no', 'help', 'please', 'understand']);
    expect(ids('salamat', 'alphabet-a-m')).toEqual([]);
    expect(ids('', 'missing-module')).toEqual([]);
    expect(ids('xyz')).toEqual([]);
  });
});
