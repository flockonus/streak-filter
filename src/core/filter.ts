/**
 * Filter model: one `[column, operator, value]` tuple per chip in the bar.
 * Plain data (structured-clone safe), so it can be posted to a filtering Worker as-is.
 *
 * How several filters combine (the engine must follow this; see JOURNAL.md):
 *  - `:` equals and `~` contains — any number per column; a row matching any of them passes
 *    (OR within the column).
 *  - `>` more than and `<` less than — one of each per column; both must hold (a range).
 *  - `$SET` — one per column; the cell must have a value.
 *  - `$NONE` (alias `$NULL`) — the cell must be empty; the column's only filter.
 *  - `!` not equal — any number; applied last, removing every row that equals one of them.
 *  - Different columns combine with AND.
 *
 * "One per column" is kept by knocking out, never by blocking: a new filter replaces the
 * filters it `conflicts` with on its column.
 */
import type { ColumnType } from './types.js';

/**
 * `:` equals · `>` more than · `<` less than · `~` contains · `!` not equal ·
 * `$SET` has a value · `$NONE` is empty.
 */
export type FilterOperator = ':' | '>' | '<' | '~' | '!' | '$SET' | '$NONE';

/** Every operator, in the order the bar offers them (`:` first: it's the default). */
export const FILTER_OPERATORS: readonly FilterOperator[] = [
  ':',
  '>',
  '<',
  '~',
  '!',
  '$SET',
  '$NONE',
];

const TEXT_OPERATORS: readonly FilterOperator[] = [':', '~', '!', '$SET', '$NONE'];

/** Operators a column carries once: a second bound on the same side, or a second
 * "has a value" / "is empty", means nothing. */
const ONCE_PER_COLUMN: readonly FilterOperator[] = ['>', '<', '$SET', '$NONE'];

/** Word operators by the names they can be typed as (case-insensitive), aliases included. */
const OPERATOR_NAMES: Partial<Record<FilterOperator, readonly string[]>> = {
  $SET: ['$SET'],
  $NONE: ['$NONE', '$NULL'],
};

/**
 * The operators that make sense for a column type: text has no ordering (`>` / `<`), and a
 * dropdown's value or an email address is text.
 */
export function operatorsFor(type: ColumnType): readonly FilterOperator[] {
  return type === 'number' || type === 'date' ? FILTER_OPERATORS : TEXT_OPERATORS;
}

/** `$SET` and `$NONE` test the cell itself: their filters carry an empty value. */
export function takesValue(operator: FilterOperator): boolean {
  return !(operator in OPERATOR_NAMES);
}

/**
 * Whether two filters on the same column can't both stand, so the newer knocks out the older:
 * a second `>` / `<` / `$SET` / `$NONE`, or `$NONE` against anything.
 */
export function conflicts(a: FilterOperator, b: FilterOperator): boolean {
  return a === '$NONE' || b === '$NONE' || (a === b && ONCE_PER_COLUMN.includes(a));
}

/** Word operators among `among` whose name or alias starts with `typed`: `$n`, `$nul` → `$NONE`. */
export function operatorsNamed(typed: string, among: readonly FilterOperator[]): FilterOperator[] {
  const prefix = typed.toUpperCase();
  return among.filter((operator) =>
    (OPERATOR_NAMES[operator] ?? []).some((name) => name.startsWith(prefix)),
  );
}

export function isFilterOperator(value: string): value is FilterOperator {
  return (FILTER_OPERATORS as readonly string[]).includes(value);
}

export interface Filter {
  columnId: string;
  operator: FilterOperator;
  /** As typed; interpreting it per column type is the engine's job. Empty for `$SET` / `$NONE`. */
  value: string;
}
