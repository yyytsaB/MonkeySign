export type Theme = 'standard' | 'high-contrast';

/** Driven port: remembers the learner's display preference on this device only. */
export interface ThemeStoragePort {
  readTheme(): Theme;
  writeTheme(theme: Theme): void;
}
