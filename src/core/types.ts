/**
 * Table data model. Plain data only (structured-clone safe), so the same objects can be
 * posted to a filtering Worker unchanged.
 */

/** Column value types. They drive formatting now and filter operators later. */
export type ColumnType = 'text' | 'number' | 'date';

export interface Column {
  /** Stable key into `Row.values`. */
  id: string;
  /** Header label, shown as-is (any script, emoji welcome). */
  title: string;
  type: ColumnType;
}

/**
 * A single cell. `null` (or a missing key) is an empty cell.
 * Dates are epoch milliseconds (`Date.getTime()` / `new Date(ms)`): cheap to compare and sort,
 * clone-safe. Calendar dates are stored at UTC midnight.
 */
export type CellValue = string | number | null;

/** One row of the pipeline — a Streak "box". */
export interface Row {
  id: string;
  values: Partial<Record<string, CellValue>>;
}
