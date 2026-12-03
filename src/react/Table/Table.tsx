import { memo, useMemo } from 'react';
import type { Column, Row } from '../../core/index.js';
import { cx } from '../cx.js';
import { createCellFormatter, type CellFormatter } from './formatCell.js';
import styles from './Table.module.css';

export interface TableProps {
  columns: readonly Column[];
  rows: readonly Row[];
  /** BCP 47 locale for numbers and dates. Defaults to the browser's. */
  locale?: string | undefined;
  /** Extra class on the root (the scroll container) — size it from the host layout. */
  className?: string | undefined;
}

/**
 * Spreadsheet-like view. The root is the scroll container; the header row stays pinned while
 * rows scroll natively (both axes, so wide pipelines work).
 */
export function Table({ columns, rows, locale, className }: TableProps) {
  const cells = useMemo(
    (): CellSpec[] =>
      columns.map((column) => ({
        column,
        format: createCellFormatter(column, locale),
        className: cx(styles.cell, column.type === 'number' && styles.numeric),
      })),
    [columns, locale],
  );

  return (
    <div className={cx(styles.root, className)}>
      <table className={styles.table}>
        <thead>
          <tr>
            {cells.map(({ column, className }) => (
              <th key={column.id} scope="col" className={cx(className, styles.header)}>
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <TableRow key={row.id} row={row} cells={cells} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface CellSpec {
  column: Column;
  format: CellFormatter;
  className: string;
}

/** Memoised: when filter results stream in, only the appended rows render. */
const TableRow = memo(function TableRow({ row, cells }: { row: Row; cells: readonly CellSpec[] }) {
  return (
    <tr>
      {cells.map(({ column, format, className }) => (
        <td key={column.id} className={className}>
          {format(row.values[column.id])}
        </td>
      ))}
    </tr>
  );
});
