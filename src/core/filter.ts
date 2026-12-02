/**
 * Filter model: one `[column, operator, value]` tuple per chip in the bar.
 * Plain data (structured-clone safe), so it can be posted to a filtering Worker as-is.
 *
 * How several filters combine (the engine must follow this; see JOURNAL.md):
 *  - `:` equals and `~` contains — any number per column; a row matching any of them passes
 *    (OR within the column).
 *  - `>` more than and `<` less than — at most one of each per column; both must hold (a range).
 *  - `!` not equal — any number; applied last, removing every row that equals one of them.
 *  - Different columns combine with AND.
 */
import type { ColumnType } from './types.js';

/** `:` equals · `>` more than · `<` less than · `~` contains · `!` not equal. */
export type FilterOperator = ':' | '>' | '<' | '~' | '!';

/** Every operator, in the order the bar offers them (`:` first: it's the default). */
export const FILTER_OPERATORS: readonly FilterOperator[] = [':', '>', '<', '~', '!'];

const TEXT_OPERATORS: readonly FilterOperator[] = [':', '~', '!'];

/** Operators a column may carry only once: a second bound on the same side is meaningless. */
const ONCE_PER_COLUMN: readonly FilterOperator[] = ['>', '<'];

/** The operators that make sense for a column type: text has no ordering (`>` / `<`). */
export function operatorsFor(type: ColumnType): readonly FilterOperator[] {
  return type === 'text' ? TEXT_OPERATORS : FILTER_OPERATORS;
}

/**
 * The operators a new filter on a column can still use, given the operators of the column's
 * other filters: `>` and `<` drop out once taken.
 */
export function availableOperators(
  type: ColumnType,
  usedOnColumn: readonly FilterOperator[],
): FilterOperator[] {
  return operatorsFor(type).filter(
    (operator) => !(ONCE_PER_COLUMN.includes(operator) && usedOnColumn.includes(operator)),
  );
}

export function isFilterOperator(value: string): value is FilterOperator {
  return (FILTER_OPERATORS as readonly string[]).includes(value);
}

export interface Filter {
  columnId: string;
  operator: FilterOperator;
  /** As typed; interpreting it per column type is the engine's job. */
  value: string;
}
