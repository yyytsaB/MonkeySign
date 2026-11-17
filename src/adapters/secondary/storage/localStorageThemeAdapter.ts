import type { Theme, ThemeStoragePort } from '../../../ports/outbound/themeStoragePort';

const KEY = 'handson.theme';

// Storage can be disabled, full, or throw on access (private mode, school lockdowns).
// A failed read means "standard"; a failed write keeps the in-session choice.
export function createLocalStorageThemeAdapter(): ThemeStoragePort {
  return {
    readTheme(): Theme {
      try {
        return window.localStorage.getItem(KEY) === 'high-contrast' ? 'high-contrast' : 'standard';
      } catch {
        return 'standard';
      }
    },
    writeTheme(theme) {
      try {
        window.localStorage.setItem(KEY, theme);
      } catch {
        // Preference simply isn't remembered.
      }
    },
  };
}
