/**
 * `streak-filter` — public React API.
 *
 * Styles ship separately: hosts add `import 'streak-filter/style.css'` once.
 * The framework-free engine is available on its own as `streak-filter/core`.
 */
export { FilterBar } from './react/FilterBar/FilterBar.js';
export type { FilterBarProps } from './react/FilterBar/FilterBar.js';
export { GroupBar } from './react/GroupBar/GroupBar.js';
export type { GroupBarProps } from './react/GroupBar/GroupBar.js';
export { Table } from './react/Table/Table.js';
export type { TableProps } from './react/Table/Table.js';
export { useFilteredRows } from './react/useFilteredRows.js';
export type { FilteredRows, UseFilteredRowsOptions } from './react/useFilteredRows.js';
