/**
 * Filter model: one `[column, operator, value]` tuple per chip in the bar.
 * Plain data (structured-clone safe), so it can be posted to a filtering Worker as-is.
 */

/** `:` equals · `>` more than · `<` less than · `~` includes · `!` not equal. */
export type FilterOperator = ':' | '>' | '<' | '~' | '!';

export const FILTER_OPERATORS: readonly FilterOperator[] = [':', '>', '<', '~', '!'];

export function isFilterOperator(value: string): value is FilterOperator {
  return (FILTER_OPERATORS as readonly string[]).includes(value);
}

export interface Filter {
  columnId: string;
  operator: FilterOperator;
  /** As typed; interpreting it per column type is the engine's job. */
  value: string;
}
