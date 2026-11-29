/**
 * The optional welcome answers (onboarding): why the learner studies FSL and their signing experience. Two fixed
 * choices from short lists, kept on this device only: never a name or any free text (RA 10173).
 */
export const MOTIVATIONS = ['FAMILY', 'SCHOOL', 'COMMUNITY', 'CULTURE', 'ACCESSIBILITY', 'OTHER'] as const;
export const EXPERIENCES = ['BEGINNER', 'OTHER_SIGN_LANGUAGE', 'SOME_FSL'] as const;
export type Motivation = (typeof MOTIVATIONS)[number];
export type Experience = (typeof EXPERIENCES)[number];

export interface WelcomeAnswers {
  motivation: Motivation | null;
  experience: Experience | null;
}

const pick = <T extends string>(list: readonly T[], value: unknown): T | null => (list.includes(value as T) ? (value as T) : null);

export const serializeWelcome = (answers: WelcomeAnswers): string =>
  JSON.stringify({ v: 1, motivation: answers.motivation, experience: answers.experience });

/** The stored answers, or null when the learner has not been welcomed yet (nothing, or nothing readable, stored). */
export function parseWelcome(raw: string | null): WelcomeAnswers | null {
  if (raw === null) return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown> | null;
    if (!data || data.v !== 1) return null;
    return { motivation: pick(MOTIVATIONS, data.motivation), experience: pick(EXPERIENCES, data.experience) };
  } catch {
    return null;
  }
}

const MOTIVATION_LINES: Record<Motivation, string> = {
  FAMILY: 'Every sign brings you closer to family and friends.',
  SCHOOL: 'A new skill for school and work, one sign at a time.',
  COMMUNITY: 'Thank you for learning to meet the Deaf community in FSL.',
  CULTURE: 'FSL has its own grammar and culture: enjoy discovering it.',
  ACCESSIBILITY: 'Every sign you learn makes a space more inclusive.',
  OTHER: 'Whatever brought you here, welcome.',
};

/** The line under the home page greeting. */
export function welcomeLine({ motivation, experience }: WelcomeAnswers): string {
  if (motivation) return `${MOTIVATION_LINES[motivation]} Pick up your next lesson.`;
  if (experience === 'BEGINNER') return 'Start with the FSL alphabet: one hand shape at a time.';
  if (experience === 'OTHER_SIGN_LANGUAGE') return 'FSL differs from ASL and other sign languages: watch the hand shapes closely.';
  if (experience === 'SOME_FSL') return 'Build speed with the Fingerspell Speedrun and keep your streak with the Daily Review.';
  return 'Pick up your next FSL lesson or sharpen your fingerspelling today.';
}
