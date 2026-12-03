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

## 2026-12-02 — Column autocomplete (stacked PR 2, branch `pr/filter-chips`)

First stage of the filter grammar: `column` → `operator` → `value` → chip, typed in one input.
This PR covers the column stage; the accepted column becomes a `Status:` token in front of the
input, and the value stage is only a stub (Escape / Backspace on empty go back).

**Matching lives in core** (`src/core/search/`), as `createColumnSearch(columns)` →
`search(query)`. It's pure and tested in Node. It runs on the main thread: with 1,000 columns a
search takes 0.06 ms (1 char) to 3.7 ms (10 chars, worst case), so a Worker round trip
isn't worth it.

**Scoring.** The match starts at an anchor, and the anchor sets the best possible score:
title start 1.0, later word start 0.95, inside a word ("contains") 0.5. Each typo then takes
0.1 off for a QWERTY neighbour ("fat finger") or 0.2 for any other wrong, missing, extra or
swapped letter (weighted Damerau–Levenshtein, approximate-prefix form). Costs are integers in
tenths, so budgets compare exactly. Choices beyond the brief, open to revisit:

- **The first character must match exactly at the anchor.** Without this, 2–3 character queries
  fuzzily matched nearly every title. With it, typing more only narrows the set and every result
  is explainable. Cost: a typo in the first letter isn't forgiven.
- Typo budget: none at 1 char (title/word starts only, no contains), one edit for 2–4 chars,
  two from 5. Two QWERTY slips cost the same as one other edit.
- Swapped neighbours count as one edit (0.2): a common typo the brief didn't list.
- A word starts after any non-letter/digit, not only a space (`e-mail`, `(EUR)`, emoji).
- Case- and accent-insensitive (`sao` → `São Paulo`). Spans map back to the original title for
  highlighting, including CJK and emoji.
- Ties keep column order. That's predictable, and the host controls the order.
- Known noise: `st` also lists `クレーン Cranes` at 0.4 (a trailing `s` plus a "missing" `t`).
  It ranks last. A minimum score, or no typos in contains mode under 3–4 chars, would remove it
  if it's a problem with real column sets.

**Combobox UI.** WAI-ARIA 1.2 pattern: focus stays in the input, `aria-activedescendant` points
to the highlighted option, and options are picked on `mousedown` so the input never blurs. Keys:
typing opens the list from 1 char; ↑/↓ move and wrap (↓ on an empty input browses every column);
Enter / Space / `:` accept; Escape closes the list, then clears the input. Space and `:` never
end up in a column query, so they're always swallowed. Keys are ignored during IME composition
(Japanese input uses Enter/Space to confirm). Tab is deliberately not an accept key here, because
the brief reserves it for the value stage.

**Listbox is not portaled yet**: it's absolutely positioned under the input, inside the bar.
That's enough for the demo. If a host clips overflow, the next step is the Popover API (top
layer) rather than a React portal. The theme `composes` rule is already in place for that.

**`FilterBar` now requires `columns`.**

Tooling notes: Vitest 5 has no `bench()` (the `bench` script is now dead; timings above were
measured ad hoc). happy-dom computes `<mark>`-split accessible names as `"Start dat e"`, so the
tests find options by text content. `@testing-library/user-event` needs the named `userEvent`
import under NodeNext.

## 2026-12-02 — Chips: `[column, operator, value]`, editable like text (same branch)

Revised on review: a chip is the whole tuple, not just the column. It's created on Enter / Tab
in the value part, and only once there is a value (an empty value might later mean "is empty",
but that's undecided).

**State is pure functions** (`src/react/FilterBar/barState.ts`, no React): `chips`, the
`tail` draft (the new filter after the last chip, always present), and an optional `edit`
(a chip reopened in place). The tail is kept while a chip is edited, so clicking into a chip
never throws away half-typed text.

**Editing.** Clicking any part (column, operator, value) reopens the chip with the input on that
part and the caret where you clicked (`document.caretPositionFromPoint`; without it, the
caret goes to the end). Rules:

- While a chip is being edited it is left out of `onChange` (not applied). It shows a dashed
  outline instead of a fill.
- Leaving it (Enter / Tab, ← → out, clicking elsewhere, focus leaving the bar) commits the
  edit if it's complete, otherwise restores the original. Escape always restores.
- Changing the column keeps the operator and value.

**Keyboard, as if the bar were text:** ← at the start of a part goes to the previous part, then
into the previous chip at its end. → at the end goes forward, out of an edited chip into the
next one. Backspace at the start of the value or operator steps back a part. At the start of
the column it removes the chip before it ("backspace into the chip"). × removes a chip too.

**Operators** are typed, not picked from a list yet: in the operator part, type one of
`: > < ~ !`. As a shortcut, an operator typed first in an empty value replaces the current one
(`Budget:` then `>` gives `Budget >`). The operator autocomplete from the brief is still to do.

**Printable characters are read from the text (`onChange`), not from keydown.** Found while
testing in the browser: text inserted without a usable `keydown.key` (paste, IMEs, Android
virtual keyboards) skipped Space / `:` / operator handling. Now keydown only handles
navigation keys (Enter, Tab, Escape, arrows, Backspace). The input diffs old and new text to
find the one character typed. Pasting a whole expression (`city:Tokyo`) is not parsed. That
could be a follow-up.

**Segments are `<button tabIndex={-1}>`**: screen readers can activate them, they're not tab
stops, and keyboard users reach them with ← →. Each chip is a `role="group"` labelled in words
("Budget more than 1000"). The operator's title says what it means.

**Public API:** `defaultFilters` (uncontrolled; filters on unknown columns are dropped) and
`onChange(filters)`. `onChange` is called with the applied filters only when they actually
change (compared by content, so StrictMode double effects don't re-emit). New in core:
`Filter`, `FilterOperator`, `FILTER_OPERATORS`, `isFilterOperator`.

**Lint-driven shape:** the React Compiler lint (`react-hooks` v7) rejects refs reached through
helpers called during render. So the draft UI is a `ChipParts` component, and input handlers sit
directly on the two `<input>`s instead of inside a props object.

## 2026-12-02 — Accept keys revised: Enter / Tab / `:` (not Space)

Revised on review. A column is accepted with Enter, Tab or `:` (or a click). Space is now plain
text in the column query, so multi-word titles can be typed: `start d` finds `Start date`. The
matcher already handled spaces, because it keeps inner whitespace and only trims the ends.
This replaces "Tab is not an accept key" above. Tab accepts only when there's a column to accept;
otherwise it moves focus out of the bar as usual. In the operator part, Space still moves on to
the value.

The bar holds any number of chips. Each chip is an independent filter; how they combine (all /
any) is the engine's call, still to come.

## 2026-12-02 — Operator step (same branch)

Once a column is accepted (Enter, Tab or a click), the input moves to the operator and a list of
operators opens, with `:` highlighted by default. When editing a chip, the chip's own operator is
highlighted. Pick with ↑ ↓ then Enter / Tab / Space, by clicking, or by typing the symbol.

|     | meaning   | text | number | date |
| --- | --------- | ---- | ------ | ---- |
| `:` | equals    | ✓    | ✓      | ✓    |
| `>` | more than |      | ✓      | ✓    |
| `<` | less than |      | ✓      | ✓    |
| `~` | contains  | ✓    | ✓      | ✓    |
| `!` | not equal | ✓    | ✓      | ✓    |

**Which operators a type allows is a core rule** (`operatorsFor(type)`), because the filter engine
must enforce the same thing. `>` / `<` don't apply to text. An operator a column can't take is
never offered, ignored when typed in the operator step, and dropped from `defaultFilters`. When a
chip's column changes to one that can't take its operator, the operator falls back to `:`.

**Shortcut, generalised from `:`:** typing any operator right after a column query (`budget>`,
`cit!`) settles both and moves to the value. If the operator doesn't apply to that column
(`stat>`), the column is still settled and the input lands on the operator list, which shows what
the column does allow. Consequence: `: > < ~ !` can't be typed into a column query (titles
containing them are still found by their other letters).

**Removed: the value-part operator shortcut** (an operator typed first into an empty value used to
replace the current one). The operator now has its own step, and a value may legitimately start
with `!` or `~`.

**Labels** now use the brief's words: equals, more than, less than, contains, not equal. They
appear in the list, in operator tooltips and in chip names for screen readers ("Budget more than
1000").

**One generic `Listbox`** serves both popups (it replaces `ColumnSuggestions`). What each option
looks like is in `Options.tsx`. Arrow navigation is shared too.

## 2026-12-02 — Several filters, and how they combine (same branch)

The demo now starts with an empty bar; `defaultFilters` stays in the API for saved views.

**Combination rules (from review). The filter engine must implement exactly this:**

| Operator      | Per column  | Combines as                                       |
| ------------- | ----------- | ------------------------------------------------- |
| `:` equals    | any number  | OR with the column's other `:` / `~` filters      |
| `~` contains  | any number  | OR with the column's other `:` / `~` filters      |
| `>` more than | at most one | AND (with `<`, a range)                           |
| `<` less than | at most one | AND (with `>`, a range)                           |
| `!` not equal | any number  | last pass: removes every row equal to any of them |

Different columns combine with AND. Per row, in order:

1. For each column with `:` / `~` filters, at least one must match (OR within the column).
2. For each column with `>` / `<`, every bound must hold.
3. Steps 1 and 2 must hold on every column (AND across columns).
4. Last pass: drop the row if it equals any `!` filter, on any column.

Notes for the engine:

- **Grouping**: by column, then by operator, so each row costs one pass. Precompute per filter
  (parse numbers and dates, lowercase text once), not per row. That fits the Worker plan.
- `:` and `~` share one OR group. That's my reading of the brief ("can have multiple, will behave
  like an OR"), so `Status: Planning` + `Status ~ hold` shows both. Confirm when building.
- `!` being a removal pass means it wins over anything else: `Status: Done` + `Status ! Done` shows
  nothing for that column.
- Open questions: case and accent sensitivity for text `:` (the column search folds both); how
  `~` reads numbers and dates (formatted text, or raw digits?); empty cells (suggest: they never
  match `:` / `~` / `>` / `<` and are never removed by `!`); how to parse date values (`2026`,
  `2026-03`, relative dates).
- Not yet the brief's "all / any" toggle: these fixed rules replace it for now.

**What the bar enforces now:** `>` and `<` are offered only while the column doesn't already
have one. The rule is core's `availableOperators(type, usedOnColumn)`, and the bar's
`operatorsAvailable(state, column)` applies it. A chip being edited doesn't count against
itself, so it keeps its own `>`. Typing a taken `>` after a column lands on the operator list,
the same as an operator the type can't take. A repeated `>` / `<` in `defaultFilters` is dropped
(first one wins). Alternatives considered for a second `>`: replace the old chip, or jump into
it. Both are surprising side effects of typing, so it's simply not offered.

Duplicate chips (`Status: Done` twice) are allowed. They're harmless under OR and not worth a rule
yet.

## 2026-12-02 — Review tweaks: operator fallthrough, safer Backspace, click to browse (same branch)

**Operator step: any other character starts the value.** Typing something that isn't an operator
(or Space) while the operator list is open sets the operator to `:` (the default, not whatever is
highlighted) and puts the character into the value: `status` Enter `P` gives `Status: P…`. When
editing a chip, the character goes in front of the existing value, as if typed right after the
operator. An operator the column can't take (`>` on text) is still ignored rather than becoming
value text. Multi-character pastes into the operator step are ignored.

**Backspace removes a chip in two steps.** The first Backspace at the start of the input selects
the chip before it (tinted fill, accent border, `data-selected`). The second removes it. Any other
key, typing, clicking, or leaving the bar deselects it. A polite live region tells screen-reader
users "Press Backspace again to remove …". The selection is tracked by chip key, not index, so it
can't point at the wrong chip after a change. × still removes in one click: it's explicit.

**Clicking the column input opens the column list** (every column when empty). Keyboard focus
(Tab) doesn't, so tabbing through a page doesn't pop a list open. ↓ opens it from there.

## 2026-12-02 — `$SET` and `$NONE` (same branch)

Two operators at the bottom of the list, for every column type. They test the cell itself, so they
take no value (`Filter.value` is `''`):

| Operator                | Meaning     | Per column                 | Combines as              |
| ----------------------- | ----------- | -------------------------- | ------------------------ |
| `$SET`                  | has a value | at most one                | AND                      |
| `$NONE` (alias `$NULL`) | is empty    | at most one, and exclusive | the column's only filter |

**For the engine:** `$SET` adds "cell is non-empty" to the column's conditions (AND, alongside
the `:` / `~` OR group and the `>` / `<` range). `$NONE` makes the column's single condition
"cell is empty", and the bar guarantees nothing else is on that column. Open: what counts as
empty. `null` and a missing key, surely. What about `''` and whitespace-only text? I'd say yes.
The table already renders all of these as empty.

**`$NONE` is exclusive, both ways.** Committing `$NONE` knocks out every other chip on its column.
Committing anything on a column that has `$NONE` knocks the `$NONE` out, so the newest intent
wins. The rule is core's `conflicts(a, b)` (just "either is `$NONE`"). `defaultFilters` keep the
first of two conflicting filters, like the other once-per-column rules.

**Knocked-out chips fall away.** They're marked `leaving` in state rather than deleted at once.
From that moment they count nowhere (not applied, not offered against, not reachable with ← or
Backspace, not clickable, `aria-hidden`), so the logic is final immediately. They stay only for a
350 ms CSS animation: `translateY` + `rotate` + `opacity`, compositor-only (no layout). On
`animationend` the chip is dropped (`dropChip`). Under `prefers-reduced-motion` the animation
lasts 1 ms rather than `none`, so `animationend` still fires and the chip is still removed.

**Typing them: `$` starts a word operator.** In the operator step, `$` switches the input to a
small name search over the available word operators (`$` lists both, `$n` / `$nul` → `$NONE`,
case-insensitive, aliases via core's `operatorsNamed`). Enter / Tab / Space takes the highlighted
one, and Backspace edits the word (deleting the `$` returns to the plain list). In the column
step, `$` settles the column and starts the word right away (`status$n` Enter). With ↑ from the
top, the list wraps to them.

Picking a valueless operator creates the chip immediately (no value step). Its chip has two parts,
column and operator. → from its operator leaves the chip, the way → at the end of a value does.
Spoken labels: "Status has a value", "Status is empty".

## 2026-12-02 — One conflict rule: the newest chip knocks out (same branch)

Revised on review. This replaces "`>` and `<` are offered only while the column doesn't already
have one" (above). Nothing is blocked any more. Every operator the column's type takes is always
offered. When a chip is done (committed, or an edit closed), it knocks out the older chips it
conflicts with on its column, and they fall away with the `$NONE` animation. Why: if the user
types `Budget >` again, they've likely forgotten the old one, and the old one is the stale one.

The single rule is core's `conflicts(a, b)`, applied to two chips on the same column:

- the same once-per-column operator twice (`>` `>`, `<` `<`, `$SET` `$SET`, `$NONE` `$NONE`)
- `$NONE` against anything

`>` with `<` don't conflict (that's a range), and `:` / `~` / `!` repeat freely. Nothing changes
until the chip is done: while you type the new `>`, the old one still applies. While editing a
chip, it is never compared with itself.

Simplifications that fell out:

- Core: `availableOperators` is gone. What the list offers is just `operatorsFor(type)`, narrowed
  by a typed `$word`.
- Bar state: no "available" check against other chips (`othersOn` / `operatorsAvailable`
  removed). `allows(column, operator)` is type-only, and `knockOut` (via `clash`) is the one place
  conflicts are resolved.
- `defaultFilters` resolve the same way as typed filters: the later of two conflicting filters
  wins. This reverses "first wins" above.

Engine impact: none. A column still never holds two `>`, two `<`, two `$SET`, or `$NONE` plus
anything else, so the combination rules stand.

## 2026-12-02 — Filter engine, in a Web Worker, streaming (branch `pr/filter-implementation`)

The chips now filter the table. The brief's framing: filtering belongs to the backend; a Web
Worker stands in for it here, so the engine is kept trivial (one row at a time, no indexes).

**Three layers.**

- `src/core/engine/` (plain TS, tested in Node): `operand.ts` reads typed values, `compile.ts`
  turns filters into one row predicate, `scan.ts` scans in chunks, `host.ts` is the worker side
  of the protocol, with `post` / `pause` injected so it's testable without a Worker.
- `src/worker/filter.worker.ts`: ~20 lines binding the host to the Worker globals. It has its
  own `tsconfig.worker.json` (`ES2023` + `WebWorker` lib: no DOM), and ESLint holds it to the
  same rules as core, with worker globals.
- `src/react/useFilteredRows.ts`: owns the Worker, returns `{ rows, filtering }`. Public API.
  `FilterBar` gets `busy` for the spinner. The bar still doesn't filter anything itself: the
  host wires `onChange` → `useFilteredRows` → `Table` (see the demo).

**Reading values** (`operand.ts`). A value the column can't take makes the filter **skipped**
(as if absent), never "match nothing". `>` / `<` on text is skipped the same way (the bar never
offers it, but the engine enforces the core rule too).

- Numbers: keep digits and `.`, drop everything else (`1,000`, `1_000`, `$1000` → 1000). Also a
  leading `-`, which the brief didn't mention: negative values exist (losses, deltas).
  `1.2.3` is invalid rather than guessed.
- Dates: `new Date(input)`, as the brief says, then reduced to a **calendar day**: date-only ISO
  (`2026-03-01`) parses as UTC midnight, other forms (`Mar 1 2026`) as local midnight; both
  become the day they name. Cells are compared by UTC day too, so `:` means "same day" and
  `> 2026-03-01` starts on Mar 2. Tests pass in UTC, Los Angeles, Tokyo and UTC+14. Quirks of
  `new Date` come along (`2026` is Jan 1 2026; Chrome reads `5` as May 2001); accepted for now.

**Operators per type**, as the brief. Lowercased for `:` `!` `~`, no accent folding.

| op  | text                | number                   | date                           |
| --- | ------------------- | ------------------------ | ------------------------------ |
| `:` | equal               | equal                    | same day                       |
| `>` | (skipped)           | more than                | later day                      |
| `<` | (skipped)           | less than                | earlier day                    |
| `~` | `.includes()`       | raw digits `.includes()` | the table's text `.includes()` |
| `!` | not equal (removes) | not equal (removes)      | not same day (removes)         |

- `~` on numbers matches the raw digits (`48500000`), with `,` / `_` stripped from the query so
  `~48,5` still works.
- `~` on dates matches **what the table shows** (`Mar 10, 2025`), not epoch milliseconds: digits
  of an epoch are meaningless to a user and match almost anything (`~17`). Typing a year
  (`~2026`) or a month (`~mar`) works through the formatted text. For that, the cell formatter
  moved from `react/Table` to `core/format.ts`, so the engine and the table share it; the hook
  takes a `locale` to match a `Table` given one.
- Empty cells: `null`, missing, and blank/whitespace text. They never match `:` `~` `>` `<`, and
  `!` never removes them (both open questions in the previous entry, answered as suggested).

**Combination** is exactly the table in "Several filters, and how they combine": per column,
`:` / `~` form one OR group; `>`, `<`, `$SET`, `$NONE` are AND'd; columns AND'd; `!` removes
last. Compiled once per request into a flat list of row tests; nothing is parsed per row.

**Protocol** (`host.ts`):

- `{ type: 'rows', columns, rows }`: once per dataset, and only once the user filters (no
  filters → the hook returns `rows` untouched and never starts a Worker).
- `{ type: 'filter', id, filters, locale }`: per request. Only filters cross the boundary.
- Back: `{ type: 'batch', id, indices: Uint32Array, scanned, total, done }`, one per 1,000 rows
  scanned (the brief's number; empty batches too, they carry progress). Indices, not rows: the
  main thread already has the rows. The array's buffer is **transferred**, not copied.
- A newer request supersedes the current one: the worker yields between chunks (a
  `MessageChannel` round trip; `setTimeout(0)` is clamped to 4 ms after a few nestings) and
  stops if a newer `id` arrived. The hook ignores batches for any other `id`.

**"Share buffer pointer where possible"**: done for results (transfer). Rows can't be shared:
they're objects, so they're structured-cloned once per dataset. `SharedArrayBuffer` needs
cross-origin isolation (COOP/COEP), which a Gmail extension can't count on. If the clone shows
up in profiles, the next step is columnar typed arrays for number/date columns (transferable,
or shared where isolation exists). Measured: 7 ms main-thread cost to post 20,000 rows.

**UI side of streaming.** Matches are appended, and applied at most once per animation frame
(`requestAnimationFrame`), so 100 batches don't mean 100 renders. The previous results stay
until the new request's first batch, so the table doesn't blank between keystrokes. `Table`
rows are memoised, so an append renders only the new rows.

**Spinner.** `FilterBar busy` shows a ring at the end of the line, as the brief asks. Its slot is
always there (1em), so it never shifts the input. It fades in only after 150 ms (CSS
`animation-delay`), so fast filters don't flash it on every keystroke. It's an indeterminate
`role="progressbar"` labelled "Filtering": findable by assistive tech, not announced on every
change (a live region would be noisy while typing).

**Packaging.** Vite emits the worker as its own self-contained chunk
(`dist/assets/filter.worker-*.js`), referenced with `new URL(…, import.meta.url)`, which host
bundlers (Vite, webpack 5) follow. The library build now uses `base: './'`; with the default
`/`, the worker URL pointed at the host's site root.

**Measured in the demo** (`?rows=20000`, Chrome, dev server): the worker scans 20,000 rows in
~17 ms on a first request, ~2 ms warm. But going from 20,000 shown rows to a few hundred blocks
the main thread for ~1 s: that's React and the DOM removing ~19k `<tr>`, not filtering. Table
virtualisation is the next bottleneck, and its own PR. (`?rows=N` in the demo repeats the 30
projects to N rows, numbered, for this kind of check.)

Not done, noted for later:

- The bar doesn't yet flag a skipped filter (`Budget > abc`); the chip looks applied. Core could
  export a validity check the bar uses at commit time.
- A Worker that fails to load (e.g. a strict CSP) leaves `filtering` true forever. Needs an
  `error` handler and, perhaps, an in-thread fallback.
- When filters are cleared, the worker finishes the abandoned scan (wasted work off-thread, no
  visible effect). A `cancel` message would stop it.

## 2026-12-02 — Review: values sanitised as typed, dates by `yyyy-mm-dd hh:mm:ss`, 10k demo data (same branch)

Revised on review. This replaces the previous entry's "Reading values" and the date column of its
operator table.

**One rule for what a value may hold, used on both sides.** Core's
`sanitizeValue(type, operator, text)` keeps the characters that keep the value valid and silently
drops the rest, one character at a time (so `marc` keeps `mar`, and `1.2.3` keeps `1.23`). The
bar applies it in `updateDraft`, which every draft change goes through: typing, and changing a
chip's column or operator (`Status: In progress` moved to `Budget` empties the value). The engine
reads values through it too, so a saved filter means what it would have meant typed.
`defaultFilters` left with no value are dropped. When a typed character is dropped, the input
handler writes the clean text and puts the caret back where it was, rather than at the end. A
letter typed in the operator step of a number column is ignored instead of starting the value.

- **number**: an optional leading `-`, digits, at most one `.`. Commas and letters can't be typed
  any more, so the old "strip separators" reading is gone; `~` matches the raw digits as before.
- **date**: any part of `yyyy-mm-dd hh:mm:ss`, i.e. digits, `-`, `:` and space. The brief wrote
  `hh-mm-ss`; I read it as the usual
  `hh:mm:ss`, which is what cells are matched against (`-` can still be typed anywhere, but
  `10-30` won't match a time). Or the
  start of a month abbreviation (`m`, `ma`, `Mar`), case-insensitive, except with `>` / `<`
  (months have no order across years).

**Dates are matched as text, against the cell as `yyyy-mm-dd hh:mm:ss` in UTC** (UTC is how the
table shows them). `new Date(input)` parsing, the calendar-day maths and the time-zone handling
are gone. Any leading part of the format names a period, and for this format text order is time
order, so each operator is one string comparison:

| op  | value `2026-03`                                       | value `mar` (or `m`, `ma`) |
| --- | ----------------------------------------------------- | -------------------------- |
| `:` | starts with it: March 2026                            | that month, any year       |
| `!` | removes March 2026                                    | removes that month         |
| `>` | its first 7 chars sort after it: April 2026 on        | (not allowed)              |
| `<` | sorts before it: up to Feb 2026                       | (not allowed)              |
| `~` | contains it anywhere (`~03-10`: March 10th, any year) | that month                 |

A month start matches every month it could be (`m` is March or May). `:` is a prefix, not a
substring: `: 03-10` matches nothing; `~ 03-10` is the way to say it.

**`~` on dates no longer matches the table's formatted text** (`Mar 10, 2025`), which depended
on the locale. So the cell formatter went back to `react/Table/formatCell.ts`, and `locale` is
gone from `useFilteredRows`, the worker protocol and `compileFilters`.

**Known trap, not handled:** `/` and `.` aren't date separators, so `2027/03` becomes `202703`
(and matches nothing). Mapping them to `-` would be a one-line change in `sanitizeValue`.

**Demo data.** `?rows=N` is gone: it renamed and re-priced copies of the 30 rows, so filter
results didn't line up with what one expected from the data. Replaced by a fixed dataset:

- `scripts/generate-demo-data.ts` (Faker, run by Node's type stripping: `npm run demo:data`)
  writes `demo/public/data-10k.json`. Seeded and with a fixed "today", so reruns give the same
  file. Positional rows, one per line (1.7 MB), with the column ids up front; the loader checks
  they match `demo/data.ts`.
- Rows 1–30 are the hand-written ones. 31–190: 10 rows in each of 16 languages: Korean, Arabic,
  Russian, Tagalog, Hebrew, Spanish, plus Japanese, Traditional Chinese, Georgian, Thai, Greek,
  Armenian, Nepali (Devanagari), Dhivehi (Thaana, right-to-left), Persian and Vietnamese. Names,
  cities and streets come from that locale only (no English fallback); project names are a
  street (or the city, where Faker has no streets for the locale) plus a native word for
  tower / bridge / school; country names are native. Faker has no Tagalog locale, so those 10
  rows come from small hand-written lists. Emails stay ASCII (`site12@example.sa`).
- The rest are from 24 Latin-script locales, with English country names, `first.last@example.tld`
  emails (built by hand: Faker's transliteration produced `at8hlgan` for `Atılgan`) and project
  names like `Maple Avenue Data Center`.
- Columns are consistent with the status: planned and permitting projects start in the future,
  have no inspection and mostly no cranes; completed ones finished in the past and spent
  90–112% of budget; cranes grow with budget. A few percent of cells are empty, on purpose.
- `?data=10k` fetches it. The 30 built-in rows show while it loads (they're the file's first 30),
  the full set comes in through `startTransition`, and a footer says "Loading…", "N of M rows",
  or that loading failed (keeping the 30 rows). `faker` is a dev dependency only.

Verified in the browser on the 10k set: four chips (`Budget > 10000000`, `Start date: 2027-0`,
`Start date ~ Jun`, `Project name ! harbor view tower`) give 847 rows, the same rows in the same
order as an independent check written in the page against the raw JSON.

## 2026-12-02 — Sorting, in the Worker (branch `pr/sorting-grouping`)

Click a column header to sort: descending → ascending → none, one column at a time. Natural order
(the order of `rows`) to start with. Every type sorts.

**Sorting runs in the Worker, as part of the filter request.** Why:

- Cost. Measured in Node on the 10k demo data: a text column takes ~12 ms at 10k rows and
  ~116 ms at 100k (`Intl.Collator`); numbers ~2 ms / ~20 ms. 116 ms on the main thread is a
  dropped-frames click; in the Worker it's invisible.
- It's the backend's job in the real product, and the Worker stands in for the backend.
- It keeps streaming. The worker computes a **sort order** (a `Uint32Array` permutation of row
  indices, `core/engine/order.ts`) and the filter scan walks rows in that order, so batches
  come out already sorted and the first batch is the top of the table. No protocol change beyond
  `sort` on the request; results are still transferred indices.
- Orders are **cached** per `column + direction` until the dataset changes, so typing filters
  under an active sort doesn't re-sort.

**Order rules** (`sortOrder`): text by `Intl.Collator` in the default locale (the worker's, which
is the browser's), with `numeric: true` so `Tower 2` < `Tower 10`; numbers and dates by value.
Empty cells (same rule as filtering: `null`, missing, blank text; also a non-number in a number
or date column) go **last in both directions**. Ties keep natural order in both directions
(explicit index tie-break; since revised to rely on `Array#sort` stability, see Grouping).

**Model in core** (`core/sort.ts`): `Sort { columnId, direction }`, `null` for none, and
`nextSort(current, columnId)` for the click cycle. Pure, so a host rendering its own headers gets
the same behaviour.

**API.**

- `Table` is controlled: `sort` + `onSortChange`. Without `onSortChange` the headers are plain
  (no buttons), so a read-only table stays as it was. Controlled because the host already holds
  the sort to pass it to the hook; `Table` only shows `rows` in the order given.
- `useFilteredRows` takes `sort`. The Worker now starts when there are filters _or_ a sort.
  The name stays (it would be `useVisibleRows` now); renaming is cheap if wanted.
- Wiring, as in the demo: `Table onSortChange` → state → `useFilteredRows({ …, sort })`.

**Header.** Title, then the type below it (smaller, muted). The ▼ / ▲ sits on the right, centred
across both lines (a two-row grid). It's drawn by CSS from the `<th>`'s `aria-sort`, so the
state lives in one attribute, and with empty alt text (`content: '▼' / ''`) screen readers hear
`aria-sort`, not a glyph. The arrow's slot is always there (hidden when unsorted), so sorting
never changes a column's width. A sortable header is a full-size `<button>` (the cell padding
moved onto it).

**Bug fixed in the hook** (found while verifying): after going back to natural order, the hook
still held the last Worker result, and the next request showed _that_ until its first batch (a
flash of an older sort, or of old filter results after clearing the bar). Natural order now drops
the held result.

**Measured** (Chrome, dev server, 10k rows, sort with no filters): the Worker part is ~12 ms, but
a click takes ~1.6 s to settle, with main-thread long tasks up to ~440 ms. That's React and the
DOM, not sorting. Streaming makes it worse for a re-sort: the table goes 10k → 1k → … → 10k
rows, unmounting and remounting ~9k `<tr>`. Applying only the final batch (tried, not kept)
settles in ~0.6 s; the long tasks remain (moving 10k keyed rows). Virtualising the table fixes
both: only the visible rows render, and the first sorted batch is exactly what's visible.

## 2026-12-02 — Sort cycle revised: ascending first, ▼ (same branch)

Revised on review. This replaces "descending → ascending → none" above. The first click sorts
**ascending** (smallest first) and shows **▼**; the second sorts descending and shows ▲; the
third goes back to natural order. Clicking another column starts it at ascending. The glyph
follows the reading direction of the values (they grow downwards), so ▼ means ascending here.
Only `nextSort` and the two CSS rules changed; the Worker and `aria-sort` values are untouched.

## 2026-12-02 — Grouping (same branch)

Rows with the same value in one column are shown together, each run under a sub-header with
the value and its row count. One column at most.

**Input: `GroupBar`, its own line right under the filter bar.** Kept apart from the filters so
the two aren't confused. It looks like the filter bar (its root `composes` the bar's root, input
and live-region classes) and finds columns the same way as the bar's column step: type to search
(same `createColumnSearch`, typos forgiven), ↑ ↓ wrap, ↓ or a click on an empty input browses
every column, Enter / Tab accept (Tab only when there's a match), Escape closes then clears.
Differences, deliberate: `:` and operators aren't accept keys (there's no operator step), and
accepting **replaces** the current column. The column shows as "Group by [Status ×]", using the
filter `Chip`; clicking its title reopens the list. Backspace at the start of the input selects
the chip, a second removes it, as for filter chips; × removes in one click. `Chip` gained
`removeLabel` ("Stop grouping by Status").

`GroupBar` reuses `Chip`, `Listbox` and `ColumnOption` from `react/FilterBar/`. Moving them to a
shared folder is a cheap follow-up; not done here to keep this diff about grouping.

**Controlled** (`value` + `onChange(columnId | null)`): one id is easy for the host to hold, and
the host needs it anyway for `useFilteredRows`.

**Engine: grouping is a second, stable sort, in the Worker.** `sortOrder` gained a `within`
order: the group column is sorted while ties keep their position in `within`, the user's sort.
So rows come out grouped and sorted inside each group, and still stream: the first batch is the
top of the first groups. The explicit index tie-break gave way to `Array#sort` stability (ES2019),
which is what lets the two orders compose.

- Groups are in **ascending order of their value**, empty last (`((NONE))`). Sorting by the
  grouped column orders the groups in that direction instead.
- "Same value" is `cellKey(column, cell)`, exported from core: exact text (no case or space
  folding: `In progress` and `in progress` are two groups), numbers and dates by value, empty
  per the filter rule. The table splits runs with the same function, so the two never disagree.
- Orders are cached per group column + sort, like sort orders.

**Protocol / hook:** the request carries `groupBy`. `useFilteredRows` takes `groupBy` and
**returns** `groupBy`: the grouping its `rows` actually have. It lags the one asked for until the
Worker's first batch. Without that, the table would draw sub-headers over rows that aren't
grouped yet (thousands of one-row groups, for a frame). Hosts pass `visible.groupBy` to `Table`.

**Table:** one `<tbody>` per group, starting with a `<th scope="rowgroup" colSpan>` row; the
`<tbody>` gives assistive tech the grouping for free. The label is `position: sticky; left`, so
it stays in view when a wide table scrolls sideways. Group headers don't stick vertically yet.

**Measured** on the 10k set (Chrome, dev): grouping by Status gives 5 groups, in the expected
order (checked against an independent sort of the raw JSON, with a budget sort inside groups).
Grouping by Start date gives 2,700 groups (one per day) and settles in ~1.6 s: the same
DOM-bound cost as sorting, which virtualisation addresses.

Open, for review:

- Dates group by exact day. Grouping by month or year is likely what users want for dates.
- Collapsing groups, sticky group headers, aggregates beyond the count (sum of Budget).

## 2026-12-02 — Review: group header fixes (same branch)

- **Group labels painted over the column header** when scrolled under it: the label is
  `position: sticky` (for sideways scrolling), so it's positioned like the sticky header cells and
  came later in the DOM. The header cells now have `z-index: 1`, and the table root has
  `isolation: isolate`. Without the isolation, that `z-index: 1` lifted the header over the
  filter / group suggestion lists (also `z-index: 1`, earlier in the DOM). Contained, the table's
  stacking can't reach anything outside it, ours or the host's.
- **The empty group is labelled `((NONE))`** (was "No value", muted), styled like any other group.
  Plain text rather than a muted style, so it reads as a group of its own, in line with `$NONE`.

## 2026-12-02 — Public demo on GitHub Pages (branch `demo`)

The demo is built on our machine and committed. GitHub doesn't build it, so there's no Actions
workflow to maintain. Pages settings: **Deploy from a branch**, branch `demo`, folder `/docs`.

- `npm run build:pages` runs the same demo build as `build:demo`, but writes to `docs/` instead of
  `dist-demo/`. The output folder is the only difference.
- The demo build uses `base: './'`. Asset URLs are relative, so the page works at
  `/streak-filter/` with no repo name in the config. (Merging `pr/sorting-grouping` made the
  library relative too, for its worker URL, so the config now sets `base: './'` once for both.)
- `demo/public/.nojekyll` gets copied into `docs/`. It tells Pages to skip Jekyll, which would
  hide any file whose name starts with `_`.
- `docs/` is generated output, so ESLint and Prettier ignore it. It's committed only on `demo`. To
  refresh the demo, merge the latest branch into `demo`, run `npm run build:pages`, and commit
  `docs/`.

## 2026-12-02 — Pagination (branch `pr/performance-styling`, on `pr/sorting-grouping`)

**Why:** changing the sort or grouping on 10k rows froze the page. The Worker answers in
3–10 ms; the cost was React and the browser redrawing up to 10k rows (12,700 with date groups).
Pagination and virtualisation both fix that by drawing only a few rows. Pagination came first:
it keeps the native `<table>` as it is (automatic column widths, sticky header and group labels,
any row height), keeps Ctrl+F / copy / print / screen readers working on what's shown, tests in
jsdom, needs no dependency, and matches a backend's offset/limit + total. What it costs: clicking
instead of scrolling, groups cut by page breaks, column widths that can shift between pages.

**API:** `Table` gained `pageSize` + `page` (0-based; absent `pageSize` draws every row, as
before). New controlled `Pager` (‹ 101–200 of 9,412 ›); the host places it and holds `page`.
Both use `pageRange` from core, which clamps a page past the end to the last page, so a page
number held by the host never points at nothing.

- **The host resets the page** on a new filter, sort or grouping (the demo wraps those setters).
  Not done inside `Table`: it can't tell a new request from more rows streaming in.
- **Sorting needs nothing new:** the Worker streams rows in display order, so a page is a slice
  that only fills up. Page 1 is final after the first batch; later batches only grow the total.
- **Groups are worked out over all rows, drawn per page.** A group's count is always its full
  size, and a group cut by a page break shows its header again on the next page, marked
  "· continued". Paging by group (N groups a page) was rejected: one 5k-row group would be
  one 5k-row page.
- **A new page scrolls the table to its top.** Horizontal scroll is kept.
- `Pager` buttons use `aria-disabled`, not `disabled`: a disabled button drops focus to the page.

**Measured** (10k rows, Chrome dev build, pane in view; longest main-thread task):

| Action                      | Before     | 100 a page |
| --------------------------- | ---------- | ---------- |
| Sort (text / number)        | 360–740 ms | ≤ 100 ms   |
| Group by Start date (2,700) | ~600 ms    | ≤ 50 ms    |
| Sort within groups          | ~750 ms    | ≤ 50 ms    |
| Back to natural order       | 700–990 ms | ≤ 85 ms    |

Every action now settles in under 100 ms. (Measuring with the browser pane hidden throttles
`requestAnimationFrame` to ~1/s, which showed up as 1 s "delays" that weren't ours.)

Open, for review:

- Virtualisation is still the way to get a scrolling spreadsheet. It can reuse this: `Table`
  already draws a window of rows with groups worked out over all of them.
- With pages, the Worker could send only the page (offset/limit + total), as a backend would.
  Not needed at 10k: the indices are ~40 KB.
- The pager's range is `aria-live`, so it's announced as the total grows while results stream.

## 2026-12-02 — Perf logs (same branch)

The demo logs one console line per interaction (sort, group, filter, page), from the click or
keystroke to the painted result:

```
⏱ sort 预算 Budget desc  114 ms to paint · worker 6 ms (first batch 6 ms), 10,000 of 10,000 rows
  · 2 renders, 29 ms in React · longest task 54 ms
```

**Split between library and demo.** The library never writes to the console: a host's console
isn't ours. `useFilteredRows` leaves two standard User Timing measures per request,
`WORKER_FIRST_BATCH` and `WORKER_DONE` (exported, with a `WorkerTiming` detail: rows matched,
rows in all). Hosts see them in DevTools → Performance → Timings for free. `demo/perfLog.ts`
reads them and adds the rest: React's `<Profiler>` around the table (render count and time;
off in production builds), long tasks (how long the page froze at once; Chromium only), and
"to paint", measured as a timeout after the next animation frame.

An interaction starts in the demo's change handlers and is logged after the first commit where
`useFilteredRows` isn't `filtering`. A newer interaction replaces one still running, so fast
typing logs only the last.

What it shows on 10k rows (dev build): the Worker takes 3–25 ms. Most of the ~60–140 ms is React
drawing the 100-row page (~30–45 ms, dev mode) plus layout and paint.

## 2026-12-02 — Pager polish, demo data controls (same branch)

**The pager's arrows stay put.** The range text sits over a hidden copy of the widest text,
`10,000–10,000 of 10,000` (CSS grid, both in one cell; digits are tabular), so its box never
changes size whatever the page or total. New prop `widthFor` (default 10,000) sets the numbers
room is kept for; a larger total widens it, once, past 99,999.

**`[` and `]` page back and forth** (`Pager`'s `shortcuts` prop; the demo turns it on). Off by
default: a document-wide key listener is the host's call, and two pagers on one page would both
react. Ignored while typing in an input, textarea, select or editable content, with Ctrl / Alt /
Cmd, during IME composition, and when another handler already took the key. The buttons carry
`aria-keyshortcuts` and a tooltip ("Next page (])").

**Demo data: buttons instead of `?data=10k`.** The query string was too hidden. The 10k file now
starts downloading on page load, and a bar under the panel (in the page's bottom margin) adds or
removes 1,000 rows at a time: 30 hand-written rows → 1,000 → … → 10,000. Add is disabled until the
file has loaded and at 10,000; Remove is disabled at 30. Both use `aria-disabled`, like the
pager, so clicking up to the limit keeps focus. Adding or removing rows is timed in the console.

- Kept as JSON fetched from `demo/public`, not a JS module: it parses faster than the same data as
  a JS object literal, and a 1.7 MB JSON `import` would make TypeScript type-check it.
- The page became a grid (panel, then the bar). Its column needs `minmax(0, 1fr)`: with `auto`,
  the panel grew to its table's full width and the whole page scrolled sideways.

## 2026-12-02 — Collapsible, sticky group headers (same branch)

**Collapse.** With `onCollapsedGroupsChange`, a group header is a toggle (`<button
aria-expanded>`): ▷ expanded, ▶ collapsed, drawn by CSS from `aria-expanded` like the sort
arrows. A collapsed group shows its header (with its full count) and none of its rows.

- **Groups are identified by value** (`groupId`, from `cellKey`: `"string:Completed"`, `''` for
  the empty group), so a collapsed group stays collapsed through new filters and sorts. The demo
  clears the list when the grouping column changes.
- **Pages count the rows shown.** Otherwise collapsing a 2,000-row group would leave 20 pages of
  one folded header each. A collapsed header sits where its rows would start; at a page break it
  opens the next page, and trailing ones close the last page.
- **So the collapsed list is controlled** (`collapsedGroups` + `onCollapsedGroupsChange`), like
  `page`: the host needs it for the pager's total, `groupRows(rows, column, collapsed).shown`.
- **Clicking a "continued" header** collapses the group back to the page it starts on; `Table`
  asks for that page through a new `onPageChange` and scrolls the header into view. In general,
  after a toggle the header is kept in view: collapsing a long group would otherwise leave you
  far below it.

**Layout moved to core** (`src/core/groups.ts`: `groupId`, `groupRows`, `groupsOnPage`): pure
functions, tested without React, and shared by `Table` and the host's pager total.

**Sticky headers.** An expanded group's header is `position: sticky`, `top` = the column headers'
height, which `Table` measures with a `ResizeObserver` (it depends on fonts and host styles) into
`--_head-height`. Collapsed headers don't stick: they have no rows to stay for. Stacking: column
headers `z-index: 2`, group headers 1, all contained by the table's `isolation: isolate`.

- The browser confines a sticky table cell to the **table**, not its `<tbody>`, so a header stays
  stuck after its group ends; the next expanded header slides over it (same height, opaque). On
  screen the top always shows the current group, but there's no "push" of the old header by the
  new one, and collapsed headers pass under the stuck one. A push effect would need the current
  group drawn in its own sticky row, updated on scroll; not worth it for now.

## 2026-12-02 — Fixed column widths, open cells, ➕ add to filter (same branch)

**Fixed widths.** The table uses `table-layout: fixed` with a `<col>` per column, sized by type:
text 16em, numbers and dates 9em. Hosts set them with `--sf-column-width-text` / `-number` /
`-date`. Widths no longer depend on the content, so a long name can't stretch a column, and
paging can't shift them (checked: identical on 9 pages). Spare width is shared out across the
columns. What doesn't fit ends in "…".

**Open a cell to read it all.** Clicking a non-empty cell opens its value in a read-only
`<textarea>` laid over it (select and copy work; no editing). It's as wide as the text, from
the column's width up to twice it, then wraps and grows down (`field-sizing: content`).
**One cell at a time:** clicking another cell moves the view there; Escape, or a press anywhere
outside the cells, closes it.

- One `click` listener on the table, plus one `pointerdown` on the document for "outside",
  instead of a handler per cell. That keeps rows memoised and the cells plain `<td>`s;
  `jsx-a11y` (rightly) rejects click handlers on cells. `click` rather than `pointerdown` opens
  the view, so the field's focus happens after the browser has moved focus for the press.
- The open `<td>` must not clip (the field spills out), so its own text, which still sizes the
  row, is made transparent; unclipped, it spilled out past the field.
- Stacking inside the table: column headers 3, stuck group headers 2, the open cell 1. It goes
  over rows and group labels, and under the sticky headers when scrolled.
- The `[` `]` page keys now work while an open cell has focus: read-only fields take no typing.
- Gap: cells can't be opened from the keyboard (they aren't focusable). Screen readers already
  get the full text: the "…" is CSS only.

**➕ add to filter (text columns).** `Table`'s new `onAddFilter` adds ➕ to an open text cell,
asking for `{ column, ':', value }`. It goes through the filter bar, so the filter becomes a
real chip: `FilterBar` takes a `ref` with `addFilter(filter)` (React 19 `ref` prop). From there
the usual path follows: `onChange`, new results from the Worker, back to page 1, a timing line.

- It's committed as if typed, so the bar's rule applies: it knocks out the filters it conflicts
  with (`$NONE` on that column, for one). New for this path: a `:` also knocks out a `!` on the
  same value, since the two together match nothing.
- Adding a filter the bar already has (same column, operator, value; any case) changes nothing.
  Two different values on one column add up, as typed `:` chips do: OR within the column.
- An imperative handle rather than making the bar controlled: the bar's state (chips being
  edited, knocked-out chips animating away) is richer than the `Filter[]` it reports.

## 2026-12-03 — ℹ️ filter cheat sheet

The syntax (`$none`, date prefixes, how filters combine) was only discoverable by accident.
`FilterBar` now ends with a round ℹ️ (`help`, on by default; `help={false}` hides it) that opens
a one-screen cheat sheet: operators, how filters combine, dates, keys, typo-tolerant columns.
Condensed to two-column tables of "type this → it does that", not prose.

- A native `<dialog>` opened with `showModal()`: focus moves in and goes back to ℹ️ on close,
  Escape closes it, the page behind is inert. No focus-trap code of ours.
- Placed like a popover: under ℹ️, right edges aligned, from the button's rect at open
  (`--_top` / `--_right`); width `min(38em, 100vw − 32px)`, scrolling if taller than what's
  left. Two columns where there's room, one on a phone. A click on the backdrop closes it.
- In the top layer, so its root does `composes: theme` like the other popovers.
- The ℹ️ border is `#bbb` as asked, not a theme variable; worth mapping to one if a host's
  dark theme needs it.
- ℹ️ is a Tab stop in the bar: Tab from an empty column part now lands on it, then leaves.

**Spinner slot gone.** The busy spinner sat in an always-present 1em slot so its coming and
going wouldn't move the input. The input already takes the rest of the line (`flex: 1`), so it
shrinks for the spinner instead; the slot only left an empty gap before ℹ️. Now the spinner
renders only while busy.

## 2026-12-03 — "Filter" / "Group by" labels

The placeholders were the only thing saying what each line was for, and they vanish once a
chip is there. Each bar now starts with a muted label, "Filter" and "Group by" (GroupBar had
one, shown only when grouped; now it's always there).

- A real `<label for>` the line's input: clicking it starts typing. The inputs keep their
  `aria-label`s ("Column", "Group by column"), which win over the label for screen readers.
- One fixed width (5.25em) for both, so chips and inputs start at the same x on both lines.
- Placeholders now say what to do rather than repeat the label: "Choose a column…" in both
  (still "Add filter…" after a chip).

## 2026-12-03 — `dropdown` column type

A fourth `ColumnType`, for fields whose value is one of a named list. The list is data, not
code: a `DropdownSet` (`{ name, options }`) the host builds at runtime (in Streak, from the
pipeline's field settings), so options can change with no code change and no TypeScript enum.

- `Column` is now a union: `{ type: 'dropdown', set: DropdownSet }` or one of the other types
  without `set`. The type checker makes every dropdown carry its set, and nothing else carry
  one. Plain data, so it still goes to the Worker as-is. Several columns can share one set.
- A cell holds the option's text (`'In progress'`), as before. No ids for options yet: if a
  rename must keep its rows, cells would hold an option id and the set would map id → label.
- Engine: a dropdown's value filters as text (`:` `~` `!` `$SET` `$NONE`). It sorts and groups
  in the set's order (Planning → Permitting → In progress → On hold → Completed), as a stage
  field should. Values not in the set come after the options, in locale order, and empties last.
- The rank lives in `sortOrder` only. The group key (`cellKey`) stays the text, so two values
  that aren't in the set never fall into one group. Grouping uses the same `sortOrder`, so
  groups come out in set order with no other change.
- Demo: `status` became `dropdown: construction-status`, with its five values collected from
  the data (all 10,000 rows use them).

**Header.** The type line names the set: `dropdown: construction-status`. Dropdown columns get
their own width, `--sf-column-width-dropdown` (16em, so the set name fits).

**Open cell.** Clicking a dropdown cell opens the set's options instead of the text field. The
cell's value is marked ✓, with ➕ beside it (same `:` filter as text cells). An empty dropdown
cell opens too (`data-opens-empty`), with nothing marked and no ➕. A value that isn't in the
set is listed first, in italics, titled "Not in <set>".

- A read-only `listbox` with the value `aria-selected`. Screen readers then read it as "Status
  (construction-status), In progress, selected". The listbox takes focus on open, and Escape
  closes it, as on the text field.
- ➕ can't go inside an option (an option's content is presentational), so it's the listbox's
  sibling. To line it up with the marked option, the two share grid rows (CSS subgrid), with
  no fixed row heights.
- `<span>`s with roles, not `<ul>`/`<li>`: the popover lives in a `<td>` inside a `<span>`, and
  jsx-a11y rejects interactive roles on list elements.
- Read-only, like the rest of the table: picking an option doesn't change the cell.

## 2026-12-03 — `email` column type

A fifth `ColumnType`, plain (no set, unlike `dropdown`): text that is an address. The demo's
Contact email uses it.

- Engine: filters, sorts and groups as text. `operatorsFor` and `cellKey` now test for
  number/date, the two non-text types, rather than listing every text-like type. The `switch`es
  (`compile`, `sanitizeValue`, `formatCell`) still name each type, so the type checker flags a
  missing case when a type is added.
- Its own width, `--sf-column-width-email` (16em, as text).

**Open cell.** An email cell opens like a text cell (read-only field, ➕), with ✉ on the left: a
`mailto:` link opened in a new tab (`target="_blank"`, `rel="noopener noreferrer"`). With a
webmail handler (Gmail), the message opens beside the pipeline instead of replacing it. With a
desktop mail app, the browser opens the app and drops the blank tab.

- The address is percent-encoded (keeping `@`), so a stray `?` or `&` in the data can't add
  `cc` / `subject` / `body` to the message.
- ✉ is a link, not a button: it goes somewhere. Its name is "Email <address>", with "Send email"
  as tooltip.
- `src/react/icons/MailIcon.tsx`: a 16×16 envelope (rounded rect plus a V), stroked in
  `currentColor`, 1em square so it scales with the text, `aria-hidden`. The first file in an
  `icons/` folder, so later icons have an obvious place to go. In the accent colour, like links.

## 2026-12-03 — PR: styling pass (chips, stage colours, stage bar)

Guided by a mockup, adapted rather than copied: no portraits for people and no flags for
countries (both stay plain text), one colour for date chips rather than one per column.

**Stage colours are data.** `DropdownSet` gets an optional `colors: { [option]: cssColor }`,
next to the options it describes: in Streak both come from the pipeline's settings, so they
change together, without code. Any CSS colour, so a host can pass `var(--ds-orange)`. The
engine ignores it; it's still plain, clone-safe data. A record keyed by option, not an array
parallel to `options`, so reordering options can't shift colours onto the wrong stage.

- `toneStyle(set, option)` (`src/react/tone.ts`) turns a colour into an inline `--_tone`
  custom property; CSS draws the pill or arrow from it, neutral when there's none. One inline
  property, not inline colours, so every shade (tint, dot, border) stays in CSS.
- The demo's five are deep enough for white text (≥ 4.5:1), as the stage bar needs.

**Cells.** Dates and emails are chips (grey; light blue with ✉ before the address), dropdown
values are pills: a 13% tint of the option's colour with a dot of it. Group headers render
their value the same way (`cellContent`, shared by rows and headers).

- A chip never makes its line taller (line-height 1.5 inside the cell's 1.6), so every row
  stays one height, chips or not: 28.8px at 13px, as before.
- The email chip shows ✉ before the address, where the open cell has its clickable one, so
  it doesn't jump when the cell opens. `inline-flex`, so only the address ends in "…". The
  chip's ✉ is decorative.
- Cell box (`--_pad-y`, `--_pad-x`, `--_line`) in one place: cells, headers, group headers and
  the open-cell overlay read it, so the overlay keeps covering the cell exactly.
- Soft lines between columns (a 50% mix of the border colour), a faint hover tint on rows.
- `--sf-chip-bg` and `--sf-chip-email-bg` for hosts.

**`StageBar`.** A dropdown column's options as one run of arrows, left to right, each with its
count: where boxes stand on the way to the goal, which is what a CRM pipeline is about.

- Every option shows, in the set's order, so the path stays whole; a stage with no rows fades
  to a tint. Equal widths: widths by count would be a funnel chart, and empty stages would
  vanish.
- `countOptions(rows, column)` in core: one pass with a `Map`, rerun when `rows` changes, so
  counts move as filter results stream in. Empty cells and values not in
  the set count for no stage.
- Arrows are `clip-path` polygons overlapping by the tip, with a 3px gap. Physical left/right:
  in a right-to-left page they still point right (left as is for now).
- An `<ol>` of `<li>`s: read as a list of "Planning 304".
- On narrow widths names end in "…" first; counts always show.
- Takes a `DropdownColumn` (new core alias, `Extract<Column, { type: 'dropdown' }>`), so a
  column without a set can't be passed.

**ⓘ.** The emoji (which renders differently on every OS) is now `icons/InfoIcon.tsx`: a
stroked circle with an "i", `currentColor`, beside `MailIcon`. The button lost its border (the
icon is the circle), muted until hovered, then accent.

**Kept:** the type line under each header title. The mockup's headers are one line, which
would save ~14px, but the type line was a deliberate choice (it names a dropdown's set).

**Click a stage to filter by it.** `StageBar` takes an optional `onSelect(option)`; with it,
each stage is a `<button>` ("Show only Planning"). The demo feeds it to the bar's `addFilter`
with a new option, `{ replace: true }`.

- `replace` knocks out every other live filter on that column first, with the usual fall-away
  animation, so the stage's `:` filter is the column's only one. Without it, a second `:` on
  status would be OR'd: clicking Permitting while Planning is active would show both. Filters
  on other columns stay.
- If the bar already has that filter, it stays (no re-add, no animation) and only the others
  go; if it's already the only one, nothing changes. No toggle-off on a second click: the chip's
  × does that, and a stage that undoes itself would be surprising.
- An option on `addFilter` rather than a new handle method: it's the same placement, with a
  stronger knock-out rule. The rule lives in `barState.addFilter`, next to the others.
- Empty stages are clickable too: their 0 is under the current filters, which is exactly when
  you'd want to switch stage.
- Focus ring: the arrow's `clip-path` would clip an outline, so the `<li>` around it draws one
  with stacked `drop-shadow`s, which follow the arrow's shape.

**Not done:** counts are of the filtered rows, so once a stage is picked, every other stage
reads 0. Faceted counts (each stage counted with every filter except those on its own column)
would keep the others informative; that needs a second filter pass in the Worker.

## 2026-12-03 — Fix: `>` on a partial date

`> 2025` matched only 2026 onwards: `>` compared the cell's leading part (`2025`) with the
query, so it meant "after the whole period". It should read as `> 2025-01-01`.

- `>` and `<` now compare the whole cell with the moment the typed period starts: left-out parts
  take their first value (`2025` → `2025-01-01 00:00:00`, `2025-03` → `2025-03-01 00:00:00`).
  `<` already worked this way; the two now share `periodStart`.
- A part typed only in part is completed with 0s, its smallest completion: `2025-1` → October,
  `2025-03-1` → the 10th. A value still being typed reads as the earliest date it could become.
- Days stored at UTC midnight are their own period start, so `> 2025-03-10` still leaves the
  10th out, and `> 2025-01-01` and `> 2025` agree.
- `:` / `!` / `~` are unchanged: they still take the typed part as a period.
- The help sheet's example now reads `> 2026-03` "after Mar 1, 2026".
