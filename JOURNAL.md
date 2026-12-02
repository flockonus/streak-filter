# Journal

Implementation decisions, newest last. Each entry: what was decided, and why.

## 2026-12-02 — PR 1: scaffold & tooling

**Single package, boundaries enforced by tooling** (not a monorepo). Workspaces add overhead a
PoC doesn't need; the same separation comes from tsconfig projects + ESLint import rules.

**Headless core + default skin.** `src/core` is plain TS (filter engine), `src/react` the UI.
The host's design system may want to render with its own components; the engine may need to run
off the main thread.

**Web Worker readiness.** `tsconfig.core.json` omits the DOM lib, ESLint blocks React/CSS/UI
imports in core, core tests run in Node, `streak-filter/core` is its own entry, Vite emits
workers as ES modules. Core data types must be structured-clone safe.

**CSS Modules** over CSS-in-JS/Tailwind/Shadow DOM: zero runtime, no dependency imposed on the
host, plain `style.css` output. Additions:

- `sf-[local]-[hash]` class names — recognisable inside Gmail's DOM.
- `@layer streak-filter` — unlayered host CSS always wins, no specificity fights.
- Theming via public `--sf-*` → private `--_*` aliases, so our defaults never overwrite a host
  value inherited from an ancestor.
- Theme lives in its own module and is pulled in with `composes`, because portaled popovers
  won't inherit variables from the bar.
- Hashed class names aren't public API; hosts customise via variables, `className`, `data-*`.

**Build: Vite 8** for demo dev server, library build (ESM only, React external as a peer dep,
CSS extracted to `style.css`) and demo build. `.d.ts` emitted by `tsc`.

**TypeScript strict+** (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
`verbatimModuleSyntax`, `erasableSyntaxOnly`, …). Dropped `noPropertyAccessFromIndexSignature`:
it forces `styles['root']`. CSS class typos are caught in-editor by
`typescript-plugin-css-modules` instead of generated `.d.ts` (deliberately lighter for a PoC).

**NodeNext resolution for shipped code**, hence `.js` extensions on relative imports. Found by
`attw`: extensionless imports in emitted `.d.ts` break hosts using `moduleResolution: nodenext`.

**Version holds:** TypeScript 6.0 not 7 (`typescript-eslint` supports `<6.1`); ESLint 9 not 10
(`eslint-plugin-jsx-a11y`). Type-aware linting was prioritised over the faster compiler.

**Lint/test/package checks:** ESLint type-aware strict + react-hooks + jsx-a11y (zero warnings);
Prettier; Vitest projects (`core` in Node, `react` in happy-dom); `publint` + `attw` validate
`exports`. `npm run check` runs everything (~4s from clean).

**Editors:** VS Code and Zed both whitelist `composes` in the CSS language server and use the
workspace TypeScript so the CSS Modules plugin loads.
