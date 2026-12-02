# Project Goals:

Replace **Pipeline View Filters** that we have in Streak (theoretical exercise) - consider this a proof of concept, or engineering spike.

**rows**: In practice can have hundreds of thousands of rows (referred to as box), where a mock project will have ~10 rows - we must design with efficiency in mind.
**columns**: Often has amount of large number of columns

Current filter: Filter by criteria (all | any) combination of reasonable operators; Sort by; group by; The PoC will be simpler in this sense.

## Problems:

1. UI filter is bulky, lots of wasted space
2. Filter criteria pick the label can be LOTS of columns
    1. needs to implement search; fuzzy matching
    2. everything is click based, can be slow to interact
3. We want to see the selections and rows changing in real time
    1. UI can be more compact in the vertical way

## Constraints

1. Component should be convenient to embed in existing code base
    1. Consider how to keep contained CSS, types, components encapsulation.
    2. Consider: where we’ll be bringing this into has a mature project that has a design system in place, it should be reasonable to incorporate it in.
2. Use Typescript + React - single page is sufficient for housing the project, but it should be exported as a component that can be easily useded by others
3. Delivery:
    1. Consider **GitHub stacked PRs** for logical division, with particular focus on what deserves reviewer attention the most.

# Development directions

We go slow and deliberate, recommendations can be made within reason, human operator makes informed choices, agent has autonomy to implement.

Never commit code, at end of each task, summarize neatly to inform human. Agent can suggest commit copy.

Using CSS Modules to keep things clean and easy. This code repo must be kept clean, minimal, deliberate. Aim for high readability.

Keep a JOURNAL.md to record implementation decisions as they are made.

## Rules to keep (enforced; `npm run check` must pass)

- `src/core` = engine: no React, CSS or DOM (type-checked without DOM lib + ESLint). Types must be structured-clone safe — filtering will run in a Web Worker.
- `src/react` = UI. `demo/` imports only `streak-filter` / `streak-filter/core`, never internals.
- CSS Modules, all inside `@layer streak-filter`. Every component root (incl. portaled popovers) does `composes: theme` from `src/styles/theme.module.css`; read private `--_*` vars, hosts set public `--sf-*`.
- Relative imports in `src/` use `.js` extensions (NodeNext — keeps emitted `.d.ts` valid for all hosts).
- Toolchain held back: TypeScript 6.0 (typescript-eslint), ESLint 9 (jsx-a11y).
- In the sandbox, run npm with `npm_config_cache=$TMPDIR/npm-cache`.
- Keep `.vscode/settings.json` and `.zed/settings.json` in sync.
