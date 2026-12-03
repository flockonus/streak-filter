/**
 * Filters → one row predicate. Everything that depends only on the filters (sanitising values,
 * parsing numbers, lowercasing) happens here, once; the predicate does the per-row work only.
 *
 * Combination rules (see filter.ts and JOURNAL.md):
 *  - per column, `:` and `~` are OR'd; `>`, `<`, `$SET` and `$NONE` must each hold;
 *  - columns are AND'd;
 *  - last, a row equal to any `!` filter is removed.
 *
 * Values are read through `sanitizeValue`, as the bar does while typing. A filter left with
 * nothing usable (an empty value, `>` on text) is skipped, as if it weren't there. Empty cells
 * (`null`, missing, blank text) never match `:` `~` `>` `<`, and are never removed by `!`.
 */
import { operatorsFor, type Filter, type FilterOperator } from '../filter.js';
import type { CellValue, Column, Row } from '../types.js';
import { MONTHS, sanitizeValue } from './operand.js';

export type RowTest = (row: Row) => boolean;
type Cell = CellValue | undefined;
type CellTest = (cell: Cell) => boolean;
/** The operators that compare against a value (all but `$SET` / `$NONE`). */
type ValueOperator = Exclude<FilterOperator, '$SET' | '$NONE'>;

export function compileFilters(columns: readonly Column[], filters: readonly Filter[]): RowTest {
  const byId = new Map(columns.map((column) => [column.id, column]));
  const anyOf = new Map<string, CellTest[]>();
  const allOf: RowTest[] = [];
  const reject: RowTest[] = [];

  for (const filter of filters) {
    const column = byId.get(filter.columnId);
    const test = column && cellTest(column, filter);
    if (!test) continue;
    const id = filter.columnId;
    const onRow: RowTest = (row) => test(row.values[id]);

    switch (filter.operator) {
      case ':':
      case '~':
        anyOf.set(id, [...(anyOf.get(id) ?? []), test]);
        break;
      case '!':
        reject.push(onRow);
        break;
      case '>':
      case '<':
      case '$SET':
      case '$NONE':
        allOf.push(onRow);
        break;
    }
  }

  for (const [id, tests] of anyOf) {
    allOf.push((row) => tests.some((test) => test(row.values[id])));
  }
  return (row) => allOf.every((test) => test(row)) && !reject.some((test) => test(row));
}

/** `null`, a missing key, or blank text. Sorting uses the same rule (empties go last). */
export function isEmpty(cell: Cell): boolean {
  return cell == null || (typeof cell === 'string' && cell.trim() === '');
}

/** The test one filter makes on a cell, or `null` when there's nothing to test. */
function cellTest(column: Column, { operator, value }: Filter): CellTest | null {
  if (!operatorsFor(column.type).includes(operator)) return null; // `>` / `<` on text
  if (operator === '$SET') return (cell) => !isEmpty(cell);
  if (operator === '$NONE') return isEmpty;

  const query = sanitizeValue(column.type, operator, value).trim().toLowerCase();
  if (query === '') return null;
  switch (column.type) {
    case 'text':
    case 'dropdown':
    case 'email':
      return textTest(operator, query);
    case 'number':
      return numberTest(operator, query);
    case 'date':
      return dateTest(operator, query);
  }
}

/** Lowercased: `:` / `!` equal, `~` contains. Text has no order. */
function textTest(operator: ValueOperator, query: string): CellTest | null {
  const text = (cell: Cell) => (isEmpty(cell) ? null : String(cell).toLowerCase());
  switch (operator) {
    case ':':
    case '!':
      return (cell) => text(cell) === query;
    case '~':
      return (cell) => text(cell)?.includes(query) ?? false;
    case '>':
    case '<':
      return null;
  }
}

/** By value; `~` matches the raw digits (`48500000` contains `850`). */
function numberTest(operator: ValueOperator, query: string): CellTest | null {
  if (operator === '~') return (cell) => !isEmpty(cell) && String(cell).includes(query);
  if (!/\d/.test(query)) return null; // a lone `-` or `.`
  const operand = Number(query);
  const number = (cell: Cell) => (typeof cell === 'number' ? cell : null);
  switch (operator) {
    case ':':
    case '!':
      return (cell) => number(cell) === operand;
    case '>':
      return (cell) => (number(cell) ?? -Infinity) > operand;
    case '<':
      return (cell) => (number(cell) ?? Infinity) < operand;
  }
}

/**
 * Against the cell as `yyyy-mm-dd hh:mm:ss` (UTC, as the table shows dates), so any part of it
 * names a period: `: 2026` is that year, `: 2026-03` that month. `>` and `<` compare with the
 * moment the period starts: `> 2026` is `> 2026-01-01 00:00:00`, `< 2026-03` is before March.
 * This format compares as text in time order. `~` finds any part (`~03-10`: March 10th, any
 * year). A month name (`mar`, or the start of one) matches that month of any year.
 */
function dateTest(operator: ValueOperator, query: string): CellTest {
  if (/^[a-z]/.test(query)) {
    const months = MONTHS.flatMap((month, index) => (month.startsWith(query) ? [index] : []));
    return (cell) => typeof cell === 'number' && months.includes(new Date(cell).getUTCMonth());
  }
  const head = (cell: Cell) => isoOf(cell)?.slice(0, query.length) ?? null;
  switch (operator) {
    case ':':
    case '!':
      return (cell) => head(cell) === query;
    case '~':
      return (cell) => isoOf(cell)?.includes(query) ?? false;
    case '>': {
      const start = periodStart(query);
      return (cell) => (isoOf(cell) ?? '') > start;
    }
    case '<': {
      const start = periodStart(query);
      return (cell) => {
        const iso = isoOf(cell);
        return iso !== null && iso < start;
      };
    }
  }
}

/** The first moment of every period, as `isoOf` writes it. */
const EPOCH_START = '0000-01-01 00:00:00';

/**
 * The first moment of the period a typed date names: the parts left out take their first value
 * (`2026` → `2026-01-01 00:00:00`), and the digits a part is missing are 0s (`2026-1` → October).
 */
function periodStart(query: string): string {
  const rest = EPOCH_START.slice(query.length);
  const missing = /\d$/.test(query) ? rest.search(/\D|$/) : 0;
  return query + '0'.repeat(missing) + rest.slice(missing);
}

/** `1741564800000` → `2025-03-10 00:00:00`; `null` for anything that isn't a valid date. */
function isoOf(cell: Cell): string | null {
  if (typeof cell !== 'number' || !(Math.abs(cell) <= 8.64e15)) return null;
  return new Date(cell).toISOString().slice(0, 19).replace('T', ' ');
}
