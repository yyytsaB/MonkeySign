/**
 * The optional nickname (spec 008, user decision Nov 28, 2026): fingerspelled in FSL letters A–Z, 2–12 of them, kept
 * only in this device's progress record. Stored as signed (capitals), shown with a capital first letter.
 */
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 12;

const PATTERN = new RegExp(`^[A-Z]{${NICKNAME_MIN},${NICKNAME_MAX}}$`);

export const isNickname = (value: unknown): value is string => typeof value === 'string' && PATTERN.test(value);

/** "ANNA" → "Anna". */
export const displayNickname = (letters: string) => letters[0] + letters.slice(1).toLowerCase();
