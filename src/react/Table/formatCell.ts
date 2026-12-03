import type { CellValue, Column } from '../../core/index.js';

/** Display text for a cell; `null` means render the cell empty. */
export type CellFormatter = (value: CellValue | undefined) => string | null;

/**
 * Builds the formatter for one column. `Intl` formatters are costly to construct, so build
 * one per column and reuse it for every row.
 */
export function createCellFormatter(column: Column, locale?: string): CellFormatter {
  switch (column.type) {
    case 'number':
      return formatNumeric(new Intl.NumberFormat(locale));
    case 'date':
      // Dates are stored at UTC midnight; format in UTC too, or western time zones show the day before.
      return formatNumeric(
        new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }),
      );
    case 'text':
    case 'dropdown':
    case 'email':
      return (value) => (value == null ? null : String(value));
  }
}

/** Formats numbers; a stray string in a numeric column is shown as-is. */
function formatNumeric(formatter: { format(value: number): string }): CellFormatter {
  return (value) => {
    if (value == null) return null;
    return typeof value === 'number' ? formatter.format(value) : value;
  };
}
