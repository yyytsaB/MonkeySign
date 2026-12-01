import type { WelcomeAnswers } from '../../domain/welcome/welcome';

/** Driven port: the optional welcome answers, on this device only. null = the learner has not been welcomed yet. */
export interface WelcomeStoragePort {
  readWelcome(): WelcomeAnswers | null;
  writeWelcome(answers: WelcomeAnswers): void;
}
