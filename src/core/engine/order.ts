/**
 * Row order for a sort, as a permutation of row indices. The filter scan walks rows in this
 * order, so matches stream out already sorted. Computed once per column and direction, then
 * reused by every filter request until the dataset changes (see host.ts).
 */
import type { SortDirection } from '../sort.js';
import type { Column, Row } from '../types.js';
import { isEmpty } from './compile.js';

type Key = string | number;

/** Built once: constructing a collator is the expensive part. `numeric`: `Tower 2` < `Tower 10`. */
const collator = new Intl.Collator(undefined, { numeric: true });

/**
 * Indices of `rows` sorted by `column`. Text compares by the user's locale; numbers and dates
 * (epoch ms) by value. Empty cells (and a non-number in a number or date column) go last in
 * both directions. Ties keep their natural order in both directions too.
 */
export function sortOrder(
  rows: readonly Row[],
  column: Column,
  direction: SortDirection,
): Uint32Array {
  const keys: (Key | null)[] = rows.map((row) => sortKey(column, row.values[column.id]));
  const sorted: number[] = [];
  const empty: number[] = [];
  keys.forEach((key, index) => (key === null ? empty : sorted).push(index));

  const sign = direction === 'asc' ? 1 : -1;
  // Keys of `sorted` are never null; `?? 0` only satisfies the index check.
  sorted.sort((a, b) => sign * compare(keys[a] ?? 0, keys[b] ?? 0) || a - b);
  return Uint32Array.from([...sorted, ...empty]);
}

function sortKey(column: Column, cell: Row['values'][string]): Key | null {
  if (isEmpty(cell)) return null;
  if (column.type === 'text') return String(cell);
  return typeof cell === 'number' && !Number.isNaN(cell) ? cell : null;
}

function compare(a: Key, b: Key): number {
  return typeof a === 'number' && typeof b === 'number'
    ? a - b
    : collator.compare(String(a), String(b));
}
