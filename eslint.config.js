// @ts-check
import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'dist-demo', 'docs', 'coverage', 'node_modules'] },

  // Baseline: type-aware strict rules everywhere.
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },

  // React (library UI + demo). Core and the Worker are excluded: no browser globals there.
  {
    files: ['src/**/*.{ts,tsx}', 'demo/**/*.{ts,tsx}'],
    ignores: ['src/core/**', 'src/worker/**'],
    extends: [reactHooks.configs.flat['recommended-latest'], jsxA11y.flatConfigs.strict],
    languageOptions: { globals: globals.browser },
  },

  // ── Architectural boundaries ────────────────────────────────────────────────

  // 1. core is the engine: plain TS, no React, no CSS, no UI code. It must be able to run
  //    in a Web Worker or on a server. (tsconfig.core.json also withholds the DOM lib.)
  //    The Worker entry follows the same rules, with Worker globals.
  {
    files: ['src/worker/**/*.ts'],
    languageOptions: { globals: globals.worker },
  },
  {
    files: ['src/core/**/*.ts', 'src/worker/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'src/core must stay framework-free (Worker-safe).' },
            { name: 'react-dom', message: 'src/core must stay framework-free (Worker-safe).' },
          ],
          patterns: [
            { group: ['*.css'], message: 'src/core must not import styles.' },
            {
              group: ['../react', '../react/*', '**/src/react/**', '../styles/*'],
              message: 'core cannot depend on the UI layer.',
            },
            { group: ['**/demo/**'], message: 'The library must not import demo code.' },
          ],
        },
      ],
    },
  },

  // 2. The library never reaches into the demo.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/core/**', 'src/worker/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/demo/**', '../demo', '../../demo'],
              message: 'The library must not import demo code.',
            },
          ],
        },
      ],
    },
  },

  // 3. The demo consumes the public API only — exactly as a host app would.
  {
    files: ['demo/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/src/**', '../src', '../../src'],
              message:
                "Import from 'streak-filter' or 'streak-filter/core', not from library internals.",
            },
          ],
        },
      ],
    },
  },

  // Node-side config files.
  {
    files: ['vite.config.ts', 'eslint.config.js', 'scripts/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
