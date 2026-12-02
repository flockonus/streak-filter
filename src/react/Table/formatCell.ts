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
      return formatNumber(new Intl.NumberFormat(locale));
    case 'currency':
      return formatNumber(
        new Intl.NumberFormat(locale, { style: 'currency', currency: column.currency }),
      );
    case 'date': {
      // Dates are stored at UTC midnight; format in UTC too, or western time zones show the day before.
      const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
      return (value) => {
        if (value == null) return null;
        return typeof value === 'number' ? dates.format(value) : value;
      };
    }
    case 'text':
    case 'person':
    case 'email':
    case 'status':
      return (value) => (value == null ? null : String(value));
  }
}

function formatNumber(numbers: Intl.NumberFormat): CellFormatter {
  return (value) => {
    if (value == null) return null;
    return typeof value === 'number' ? numbers.format(value) : value;
  };
}
