import type { FslSignItem, LessonModule } from './catalog.types';

export interface SignMatch {
  moduleSlug: string;
  sign: FslSignItem;
}

/** Lower case, accents removed, hyphens read as spaces, spaces collapsed: "THANK-YOU" and "thank you" compare equal. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[-\s]+/g, ' ')
    .trim();

/** True when `query` starts one of the words of `field` (so "oo" finds "Oo", not "good"). */
const startsAWord = (field: string, query: string) => {
  const text = plain(field);
  return text.startsWith(query) || text.includes(` ${query}`);
};

/**
 * Sign Dictionary search, in catalog order: the FSL gloss, English or Filipino meaning starting with the query at a
 * word. A one-letter query finds that letter only (otherwise "n" would list every sign with a word starting with n).
 * An empty query lists every sign; `moduleSlug` narrows to one module.
 */
export function searchSigns(modules: readonly LessonModule[], query: string, moduleSlug?: string): SignMatch[] {
  const q = plain(query);
  const matches = (sign: FslSignItem) =>
    q === '' ||
    (q.length === 1
      ? plain(sign.fslGloss) === q
      : [sign.fslGloss, sign.englishMeaning, sign.filipinoMeaning].some((field) => startsAWord(field, q)));
  return modules
    .filter((m) => moduleSlug === undefined || m.slug === moduleSlug)
    .flatMap((m) => m.signs.filter(matches).map((sign) => ({ moduleSlug: m.slug, sign })));
}
