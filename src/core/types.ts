/**
 * Table data model. Plain data only (structured-clone safe), so the same objects can be
 * posted to a filtering Worker unchanged.
 */

/**
 * Column value types. They drive formatting and which filter operators apply. `dropdown` and
 * `email` hold text: one of a set's options, an address (the table links it).
 */
export type ColumnType = 'text' | 'number' | 'date' | 'dropdown' | 'email';

/**
 * The options a dropdown column picks from: a named list of values, defined at runtime (from the
 * pipeline's settings), not in code. Several columns may share one set.
 */
export interface DropdownSet {
  /** Shown in the column header: `dropdown: construction-status`. */
  name: string;
  /** The values a cell may hold, in the order they're offered. */
  options: readonly string[];
  /**
   * A colour per option, keyed by option: any CSS colour, so a host can pass its design-system
   * tokens (`var(--ds-orange)`). Presentation only: the engine ignores it. Options without one
   * show in a neutral tone.
   */
  colors?: Readonly<Partial<Record<string, string>>>;
}

interface ColumnBase {
  /** Stable key into `Row.values`. */
  id: string;
  /** Header label, shown as-is (any script, emoji welcome). */
  title: string;
}

/** A column. A dropdown carries its set; its cells hold one of the set's options (as text). */
export type Column = ColumnBase &
  ({ type: Exclude<ColumnType, 'dropdown'> } | { type: 'dropdown'; set: DropdownSet });

/** A dropdown column, with its set. */
export type DropdownColumn = Extract<Column, { type: 'dropdown' }>;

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
