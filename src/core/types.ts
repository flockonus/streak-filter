/**
 * Table data model. Plain data only (structured-clone safe), so the same objects can be
 * posted to a filtering Worker unchanged.
 */

/** Semantic column types. They drive formatting now and filter operators later. */
export type ColumnType = 'text' | 'person' | 'email' | 'status' | 'number' | 'currency' | 'date';

interface ColumnBase {
  /** Stable key into `Row.values`. */
  id: string;
  /** Header label, shown as-is (any script, emoji welcome). */
  title: string;
}

export type Column =
  | (ColumnBase & { type: Exclude<ColumnType, 'currency'> })
  | (ColumnBase & {
      type: 'currency';
      /** ISO 4217 code, e.g. `'USD'`. */
      currency: string;
    });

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
