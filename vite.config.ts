import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * One config, three jobs:
 *   `vite`                    → demo dev server (root: demo/)
 *   `vite build`              → the library (dist/: index.js, core.js, style.css)
 *   `vite build --mode demo`  → static demo site (dist-demo/; `build:pages` → docs/)
 * plus the Vitest projects under `test`.
 */
export default defineConfig(({ command, mode }) => {
  const isLibraryBuild = command === 'build' && mode !== 'demo';

  return {
    plugins: [react()],

    // The demo imports `streak-filter` like a host app would; point it at source.
    root: isLibraryBuild ? '.' : 'demo',
    resolve: {
      alias: [
        { find: /^streak-filter\/core$/, replacement: fromRoot('./src/core/index.ts') },
        { find: /^streak-filter$/, replacement: fromRoot('./src/index.ts') },
      ],
    },

    css: {
      modules: {
        localsConvention: 'camelCaseOnly',
        // Readable and prefixed, so our nodes are recognisable inside Gmail's DOM.
        generateScopedName: 'sf-[local]-[hash:base64:5]',
      },
    },

    // Filtering runs in a Web Worker, emitted as an ES module.
    worker: { format: 'es' },
    // Relative URLs for both builds. The library references its worker as
    // `new URL('./assets/…', import.meta.url)`, which the host's bundler follows; the default base
    // (`/`) would point at the host's site root. The static demo then works from any sub-path
    // (GitHub Pages serves it under /streak-filter/).
    base: './',

    build: isLibraryBuild
      ? {
          outDir: fromRoot('./dist'),
          emptyOutDir: true,
          copyPublicDir: false,
          sourcemap: true,
          target: 'es2022',
          lib: {
            entry: {
              index: fromRoot('./src/index.ts'),
              core: fromRoot('./src/core/index.ts'),
            },
            formats: ['es'],
            cssFileName: 'style',
          },
          rolldownOptions: {
            // Host app provides React (peer dependency) — never bundle it.
            external: [/^react(-dom)?(\/.*)?$/],
          },
        }
      : {
          outDir: fromRoot('./dist-demo'),
          emptyOutDir: true,
        },

    test: {
      root: fromRoot('.'),
      projects: [
        {
          extends: true,
          test: {
            name: 'core',
            root: fromRoot('.'),
            // No DOM: proves the engine runs where a Worker would run it.
            environment: 'node',
            include: ['src/core/**/*.test.ts'],
            benchmark: { include: ['src/core/**/*.bench.ts'] },
          },
        },
        {
          extends: true,
          test: {
            name: 'react',
            root: fromRoot('.'),
            environment: 'happy-dom',
            include: ['src/react/**/*.test.{ts,tsx}', 'demo/**/*.test.{ts,tsx}'],
            setupFiles: [fromRoot('./src/test/setup.ts')],
          },
        },
      ],
    },
  };
});
