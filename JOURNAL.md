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

## 2026-12-02 — Table view (stacked PR 1, branch `pr/01-table-view`)

**Data model in core** (`src/core/types.ts`): `Column { id, title, type }` and
`Row { id, values: Record<columnId, CellValue> }`, where `CellValue = string | number | null`.
Plain data, so it can go to a Worker as-is.

- Column types are only `text | number | date`. Semantic types (person, email, status, currency)
  were tried and dropped on review: more surface than the PoC needs. Filter operators key off
  these three; anything richer can be added when a filter actually needs it. Consequence: prices
  render as plain numbers, with no currency symbol.

- Dates are epoch milliseconds (`number`, `Date`-native via `getTime()` / `new Date(ms)`).
  Revised from ISO strings on review: dates need their own handling (range filters, relative
  dates), and numeric compare/sort is cheapest at 100k+ rows. Calendar dates are stored at UTC
  midnight and formatted in UTC, so western time zones don't show the day before.
- No enum for status values: they vary per client, so status is a plain `text` column.
- Rows are keyed by column id, not position: hiding or reordering columns needs no remapping.
  Columnar / typed-array storage for 100k+ rows is deferred until the filter engine exists and
  we can measure.

**Native `<table>` inside one scroll container**, header made `position: sticky`. Accessible
table semantics come free, and one container scrolls both axes, so the header always lines up
with the columns. `border-collapse: separate` because collapsed borders on sticky cells scroll
away with the rows. Virtualising later works with a `<table>` (spacer rows), so this doesn't
close that door.

**Formatting is per column, not per cell**: `createCellFormatter` builds the `Intl` formatter
once per column (memoised on `columns` + `locale`), because constructing `Intl` objects is the
expensive part. An optional `locale` prop keeps tests deterministic.

**Empty cells** render no text. CSS `:empty::after { content: '–' / '' }` draws the dash
visually and stays silent for screen readers, with no placeholder text in the DOM.

**Layout belongs to the host.** Components carry no outer border or size: the FilterBar is one
text line + 0.2em padding with a bottom rule, and the Table root is the scroll container. The demo
frames them (20vw/20dvh page padding, a flex column, `flex: 1; min-height: 0` on the table via
`className`). This should fit into an existing design system with the least friction.

**`className?: string | undefined`** on public props: under `exactOptionalPropertyTypes`,
hosts often pass CSS-module lookups (`string | undefined`), and a bare `string` rejects them.
The demo hit this straight away.

New theme token: `--sf-bg-muted` (header background).
