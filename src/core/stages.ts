/**
 * Stage counts: how many rows sit at each option of a dropdown column, such as a pipeline's
 * stages. One pass over the rows, cheap enough to rerun as filter results stream in.
 */
import type { DropdownColumn, Row } from './types.js';

/**
 * Rows per option of `column`'s set, in the set's order. Empty cells and values that aren't in
 * the set count for no option.
 */
export function countOptions(rows: readonly Row[], column: DropdownColumn): number[] {
  const { options } = column.set;
  const index = new Map(options.map((option, at) => [option, at]));
  const counts = options.map(() => 0);
  for (const row of rows) {
    const value = row.values[column.id];
    const at = typeof value === 'string' ? index.get(value) : undefined;
    if (at !== undefined) counts[at] = (counts[at] ?? 0) + 1;
  }
  return counts;
}
