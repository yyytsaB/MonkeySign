import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Hexagonal dependency rule: imports only point inward.
const frameworks = { regex: '^(react|react-dom|@mediapipe/.*)$', message: 'Inner layers stay framework-free.' };
const layer = (names) => ({
  regex: `(^|/)(${names.join('|')})(/|$)`,
  message: 'Hexagonal rule: inner layers never import outer layers.',
});
const browserGlobals = ['window', 'document', 'localStorage', 'navigator'];

export default tseslint.config(
  { ignores: ['.agents/**', '.claude/**', 'dist/**', '.e2e-build/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/domain/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [frameworks, layer(['ports', 'application', 'adapters'])] }],
      'no-restricted-globals': ['error', ...browserGlobals],
    },
  },
  {
    files: ['src/ports/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [frameworks, layer(['application', 'adapters'])] }],
      'no-restricted-globals': ['error', ...browserGlobals],
    },
  },
  {
    files: ['src/application/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [frameworks, layer(['adapters'])] }],
      'no-restricted-globals': ['error', ...browserGlobals],
    },
  },
);
