import { parseWelcome, serializeWelcome, type WelcomeAnswers } from '../../../domain/welcome/welcome';
import type { WelcomeStoragePort } from '../../../ports/outbound/welcomeStoragePort';

const KEY = 'handson.welcome';
const SKIPPED: WelcomeAnswers = { motivation: null, experience: null };

// Like the theme: storage can be disabled, full, or throw. When it cannot be read at all, the welcome is skipped (it
// would come back on every visit); a failed write still counts for this page.
export function createLocalStorageWelcomeAdapter(): WelcomeStoragePort {
  let session: WelcomeAnswers | null = null;
  return {
    readWelcome() {
      try {
        return parseWelcome(window.localStorage.getItem(KEY)) ?? session;
      } catch {
        return session ?? SKIPPED;
      }
    },
    writeWelcome(answers) {
      session = answers;
      try {
        window.localStorage.setItem(KEY, serializeWelcome(answers));
      } catch {
        // Remembered for this page only.
      }
    },
  };
}
