# streak-filter

Proof of concept: a compact, keyboard-first filter bar for pipeline views with very large
row and column counts, packaged as an embeddable React component.

## Usage (host app)

```tsx
import { FilterBar, Table, useFilteredRows } from 'streak-filter';
import type { Column, Filter, Row } from 'streak-filter/core';
import 'streak-filter/style.css'; // once, anywhere in the app

const [filters, setFilters] = useState<Filter[]>([]);
const visible = useFilteredRows({ columns, rows, filters }); // filters in a Web Worker

<FilterBar columns={columns} onChange={setFilters} busy={visible.filtering} />
<Table columns={columns} rows={visible.rows} className={styles.fillRemainingHeight} />
```

`useFilteredRows` sends the rows to a Worker once, then only the filters on each change; matches
stream back every 1,000 rows scanned and the list grows until `filtering` turns false. `busy`
shows a spinner at the end of the bar. To filter elsewhere (a server), `compileFilters` and
`scanRows` from `streak-filter/core` are the same engine.

Each chip is a `Filter` (`{ columnId, operator, value }`). `onChange` receives the filters to
apply; a chip being edited is left out until it's committed.

How filters combine: on one column, `:` equals and `~` contains are OR'd; `>` and `<` (one of each
at most, numbers and dates only) bound a range; `$SET` requires a value; `!` not equal removes
matching rows in a final pass. `$NONE` (alias `$NULL`) requires an empty cell and is the column's
only filter. `$SET` / `$NONE` carry an empty `value`. Different columns are AND'd. Nothing is
blocked while typing: a new chip replaces the ones it conflicts with on its column (a second `>`,
`<`, `$SET`, or anything against `$NONE`).

Values only take what their column type can use; anything else is dropped as it's typed (and
read the same way by the engine, via `sanitizeValue` in `streak-filter/core`):

- **text**: anything; compared lowercased, `~` is a substring match.
- **number**: an optional leading `-`, digits, one `.` at most.
- **date**: any part of `yyyy-mm-dd hh:mm:ss` (UTC, as the table shows dates), or a month
  abbreviation (`mar`, case-insensitive; not with `>` / `<`). `: 2026-03` is March 2026,
  `> 2026` is after `2026-01-01` (left-out parts take their first value), `~ 03-10` is March
  10th of any year, `: mar` is March of any year.

Empty cells match only `$NONE`.

`Table`'s root is its scroll container: give it a height (or `flex: 1; min-height: 0`) from your
layout.

`StageBar` shows a dropdown column's options as a run of arrows, each with its number of rows:
`<StageBar column={statusColumn} rows={visible.rows} />`. Give it the filtered rows and the
counts follow the filters. Colours come from the set's `colors` (`{ [option]: cssColor }`, which
also colour the table's pills); pick ones that carry white text. With `onSelect`, stages are
buttons; feed it to the bar so a click shows only that stage, replacing the column's other
filters: `filterBar.current?.addFilter({ columnId, operator: ':', value }, { replace: true })`.

The demo starts with 30 hand-written rows and downloads `demo/public/data-10k.json` in the
background; the buttons under the table add or remove 1,000 of its rows at a time. The file holds
those 30, 10 rows in each of 16 languages and writing systems, then Faker rows up to 10,000. Regenerate
it with `npm run demo:data` (seeded, so the output is stable).

### Theming

Set any `--sf-*` custom property on an ancestor, typically mapping your design-system tokens:

```css
.my-app {
  --sf-accent: var(--ds-color-primary);
  --sf-radius: var(--ds-radius-sm);
}
```

The table's chips have their own: `--sf-chip-bg` (dates) and `--sf-chip-email-bg` (emails).

All component styles live in the `streak-filter` cascade layer, so any unlayered host CSS
overrides them without specificity fights. Stable hooks for overrides: the `className` prop and
`data-*` state attributes (generated class names are not a public API).

## Layout

| Path         | What                                                                   |
| ------------ | ---------------------------------------------------------------------- |
| `src/core`   | Filter engine. Plain TS: no React, no CSS, no DOM. Worker/server-safe. |
| `src/worker` | Web Worker entry: binds the core engine to the Worker's messages.      |
| `src/react`  | Hooks and components.                                                  |
| `src/styles` | Theme contract (`--sf-*` → private `--_*` variables).                  |
| `demo/`      | Demo page. Not shipped. Imports only via `streak-filter`, like a host. |
| `scripts/`   | Dev scripts run by Node (`.ts`, type stripping).                       |

Boundaries are enforced, not just conventions:

- `tsconfig.core.json` type-checks `src/core` **without the DOM lib**; `tsconfig.worker.json`
  gives `src/worker` the WebWorker lib, still no DOM.
- ESLint forbids React/CSS/UI imports in `src/core` and `src/worker`, and deep imports from
  `demo/` into `src/`.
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
| `npm run demo:data`     | Regenerates the demo's 10k-row dataset (Faker, seeded)        |

## Toolchain notes

- **TypeScript 6.0**, not 7: `typescript-eslint` (type-aware linting) supports `<6.1` for now.
- **ESLint 9**, not 10: `eslint-plugin-jsx-a11y` doesn't support ESLint 10 yet.
- CSS Module class names are type-checked in the editor via `typescript-plugin-css-modules`
  (VS Code: use the workspace TypeScript version).
