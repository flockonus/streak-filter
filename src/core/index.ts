/**
 * `streak-filter/core` — the filter engine entry point.
 *
 * Contract (enforced by tsconfig.core.json and eslint.config.js):
 *  - No React, no CSS, no DOM APIs → runs on the main thread, in a Web Worker, or on a server.
 *  - Public data types must be structured-clone safe (plain objects, arrays, primitives;
 *    no functions or class instances) so filter state can be posted to a Worker as-is.
 */
export const CORE_API_VERSION = 0;

export type { CellValue, Column, ColumnType, DropdownColumn, DropdownSet, Row } from './types.js';
export {
  conflicts,
  FILTER_OPERATORS,
  isFilterOperator,
  operatorsFor,
  operatorsNamed,
  takesValue,
} from './filter.js';
export type { Filter, FilterOperator } from './filter.js';
export { nextSort } from './sort.js';
export type { Sort, SortDirection } from './sort.js';
export { pageRange } from './page.js';
export { groupId, groupRows, groupsOnPage } from './groups.js';
export type { GroupedRows, GroupSlice, RowGroup } from './groups.js';
export { countOptions } from './stages.js';
export type { PageRange } from './page.js';
export { compileFilters } from './engine/compile.js';
export type { RowTest } from './engine/compile.js';
export { createFilterHost } from './engine/host.js';
export { sanitizeValue } from './engine/operand.js';
export type { FilterBatch, ToFilterWorker } from './engine/host.js';
export { SCAN_CHUNK, scanRows } from './engine/scan.js';
export { cellKey, sortOrder } from './engine/order.js';
export type { CellKey } from './engine/order.js';
export { createColumnSearch } from './search/columnSearch.js';
export type { ColumnMatch } from './search/columnSearch.js';
