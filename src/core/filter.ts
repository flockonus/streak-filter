/**
 * Filter model: one `[column, operator, value]` tuple per chip in the bar.
 * Plain data (structured-clone safe), so it can be posted to a filtering Worker as-is.
 */
import type { ColumnType } from './types.js';

/** `:` equals · `>` more than · `<` less than · `~` contains · `!` not equal. */
export type FilterOperator = ':' | '>' | '<' | '~' | '!';

/** Every operator, in the order the bar offers them (`:` first: it's the default). */
export const FILTER_OPERATORS: readonly FilterOperator[] = [':', '>', '<', '~', '!'];

const TEXT_OPERATORS: readonly FilterOperator[] = [':', '~', '!'];

/** The operators that make sense for a column type: text has no ordering (`>` / `<`). */
export function operatorsFor(type: ColumnType): readonly FilterOperator[] {
  return type === 'text' ? TEXT_OPERATORS : FILTER_OPERATORS;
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
