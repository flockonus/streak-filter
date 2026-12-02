# streak-filter

Proof of concept: a compact, keyboard-first filter bar for pipeline views with very large
row and column counts, packaged as an embeddable React component.

## Usage (host app)

```tsx
import { FilterBar, Table } from 'streak-filter';
import type { Column, Row } from 'streak-filter/core';
import 'streak-filter/style.css'; // once, anywhere in the app

<FilterBar columns={columns} defaultFilters={saved} onChange={(filters) => applyFilters(filters)} />
<Table columns={columns} rows={rows} className={styles.fillRemainingHeight} />
```

Each chip is a `Filter` (`{ columnId, operator, value }`). `onChange` receives the filters to
apply; a chip being edited is left out until it's committed.

How filters combine: on one column, `:` equals and `~` contains are OR'd; `>` and `<` (one of each
at most, numbers and dates only) bound a range; `$SET` requires a value; `!` not equal removes
matching rows in a final pass. `$NONE` (alias `$NULL`) requires an empty cell and is the column's
only filter. `$SET` / `$NONE` carry an empty `value`. Different columns are AND'd. Nothing is
blocked while typing: a new chip replaces the ones it conflicts with on its column (a second `>`,
`<`, `$SET`, or anything against `$NONE`).

`Table`'s root is its scroll container: give it a height (or `flex: 1; min-height: 0`) from your
layout.

The framework-free engine is also exported on its own as `streak-filter/core` (e.g. to run
filtering in a Web Worker).

### Theming

Set any `--sf-*` custom property on an ancestor, typically mapping your design-system tokens:

```css
.my-app {
  --sf-accent: var(--ds-color-primary);
  --sf-radius: var(--ds-radius-sm);
}
```

All component styles live in the `streak-filter` cascade layer, so any unlayered host CSS
overrides them without specificity fights. Stable hooks for overrides: the `className` prop and
`data-*` state attributes (generated class names are not a public API).

## Layout

| Path         | What                                                                   |
| ------------ | ---------------------------------------------------------------------- |
| `src/core`   | Filter engine. Plain TS: no React, no CSS, no DOM. Worker/server-safe. |
| `src/react`  | Hooks and components.                                                  |
| `src/styles` | Theme contract (`--sf-*` → private `--_*` variables).                  |
| `demo/`      | Demo page. Not shipped. Imports only via `streak-filter`, like a host. |

Boundaries are enforced, not just conventions:

- `tsconfig.core.json` type-checks `src/core` **without the DOM lib**.
- ESLint forbids React/CSS/UI imports in `src/core`, and deep imports from `demo/` into `src/`.
- Shipped code uses `NodeNext` resolution, so emitted `.d.ts` files work for both bundler and
  `nodenext` consumers (verified by `attw`).

## Scripts

| Script                  | Does                                                          |
| ----------------------- | ------------------------------------------------------------- |
| `npm run dev`           | Demo dev server                                               |
| `npm run check`         | typecheck → lint → format → test → build → package checks     |
| `npm run typecheck`     | `tsc -b` across core / lib / demo / tooling projects          |
| `npm run lint`          | ESLint, type-aware strict rules, zero warnings allowed        |
| `npm run test`          | Vitest: `core` project in Node, `react` project in happy-dom  |
| `npm run build`         | Library → `dist/` (`index.js`, `core.js`, `style.css`, types) |
| `npm run check:package` | `publint` + `attw` (validates `exports` and type resolution)  |
| `npm run build:demo`    | Static demo → `dist-demo/`                                    |
| `npm run build:pages`   | Static demo → `docs/` (committed on `demo`, GitHub Pages)     |

## Toolchain notes 

- **TypeScript 6.0**, not 7: `typescript-eslint` (type-aware linting) supports `<6.1` for now.
- **ESLint 9**, not 10: `eslint-plugin-jsx-a11y` doesn't support ESLint 10 yet.
- CSS Module class names are type-checked in the editor via `typescript-plugin-css-modules`
  (VS Code: use the workspace TypeScript version).
