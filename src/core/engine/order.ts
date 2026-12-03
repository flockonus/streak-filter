/**
 * Row order for a sort or a grouping, as a permutation of row indices. The filter scan walks
 * rows in this order, so matches stream out already sorted and grouped. Orders are computed once
 * and reused by every filter request until the dataset changes (see host.ts).
 */
import type { SortDirection } from '../sort.js';
import type { CellValue, Column, Row } from '../types.js';
import { isEmpty } from './compile.js';

/** What a cell sorts and groups by: its text, or its number (dates are epoch ms). */
export type CellKey = string | number;

/** Built once: constructing a collator is the expensive part. `numeric`: `Tower 2` < `Tower 10`. */
const collator = new Intl.Collator(undefined, { numeric: true });

/**
 * The value a cell sorts and groups by; `null` for an empty cell, or for a non-number in a number
 * or date column. Rows with equal keys form one group. Exported so a view groups the same way.
 * A dropdown's key is its text; `sortOrder` ranks it by the set.
 */
export function cellKey(column: Column, cell: CellValue | undefined): CellKey | null {
  if (isEmpty(cell)) return null;
  if (column.type !== 'number' && column.type !== 'date') return String(cell); // text-like
  return typeof cell === 'number' && !Number.isNaN(cell) ? cell : null;
}

/**
 * Indices of `rows` sorted by `column`. Text compares by the user's locale; numbers and dates by
 * value; a dropdown by its set's order (values not in the set after the options, by locale).
 * Empty cells go last in both directions. Ties keep their order in `within` (another
 * order, e.g. the user's sort under a grouping), or natural order by default, in both directions.
 */
export function sortOrder(
  rows: readonly Row[],
  column: Column,
  direction: SortDirection,
  within?: Uint32Array,
): Uint32Array {
  const keys = rows.map((row) => cellKey(column, row.values[column.id]));
  const sorted: number[] = [];
  const empty: number[] = [];
  for (const index of within ?? keys.keys()) (keys[index] == null ? empty : sorted).push(index);

  const sign = direction === 'asc' ? 1 : -1;
  const rank = column.type === 'dropdown' ? optionRank(column.set.options) : NO_RANK;
  // Array#sort is stable (ES2019), so ties keep the order they were pushed in.
  // Keys of `sorted` are never null; `?? 0` only satisfies the index check.
  sorted.sort((a, b) => {
    const [x, y] = [keys[a] ?? 0, keys[b] ?? 0];
    return sign * (rank(x) - rank(y) || compare(x, y));
  });
  return Uint32Array.from([...sorted, ...empty]);
}

const NO_RANK = () => 0;

/** A key's place among `options`; anything else ranks after them all (and then by `compare`). */
function optionRank(options: readonly string[]): (key: CellKey) => number {
  const ranks = new Map(options.map((option, index) => [option, index]));
  return (key) => ranks.get(String(key)) ?? options.length;
}

function compare(a: CellKey, b: CellKey): number {
  return typeof a === 'number' && typeof b === 'number'
    ? a - b
    : collator.compare(String(a), String(b));
}
