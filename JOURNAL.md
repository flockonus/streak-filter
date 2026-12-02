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

## 2026-12-02 — Public demo on GitHub Pages (branch `demo`)

The demo is built on our machine and committed. GitHub doesn't build it, so there's no Actions
workflow to maintain. Pages settings: **Deploy from a branch**, branch `demo`, folder `/docs`.

- `npm run build:pages` runs the same demo build as `build:demo`, but writes to `docs/` instead of
  `dist-demo/`. The output folder is the only difference.
- The demo build uses `base: './'`. Asset URLs are relative, so the page works at
  `/streak-filter/` with no repo name in the config. The library build keeps `/`.
- `demo/public/.nojekyll` gets copied into `docs/`. It tells Pages to skip Jekyll, which would
  hide any file whose name starts with `_`.
- `docs/` is generated output, so ESLint and Prettier ignore it. It's committed only on `demo`. To
  refresh the demo, rebase `demo`, run `npm run build:pages`, and commit `docs/`.
