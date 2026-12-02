import { memo, useMemo } from 'react';
import { nextSort, type Column, type Row, type Sort } from '../../core/index.js';
import { cx } from '../cx.js';
import { createCellFormatter, type CellFormatter } from './formatCell.js';
import styles from './Table.module.css';

export interface TableProps {
  columns: readonly Column[];
  rows: readonly Row[];
  /** BCP 47 locale for numbers and dates. Defaults to the browser's. */
  locale?: string | undefined;
  /**
   * The current sort, shown on its column: ▼ ascending (smallest first), ▲ descending.
   * `null` / absent: natural order.
   */
  sort?: Sort | null | undefined;
  /**
   * Makes headers sortable: a click asks for the next sort (ascending → descending → none, one
   * column at a time). Usually feeds `useFilteredRows`, which does the sorting; `Table` shows
   * `rows` in the order given.
   */
  onSortChange?: ((sort: Sort | null) => void) | undefined;
  /** Extra class on the root (the scroll container) — size it from the host layout. */
  className?: string | undefined;
}

/**
 * Spreadsheet-like view. The root is the scroll container; the header row stays pinned while
 * rows scroll natively (both axes, so wide pipelines work).
 */
export function Table({ columns, rows, locale, sort = null, onSortChange, className }: TableProps) {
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
              <th
                key={column.id}
                scope="col"
                aria-sort={sort?.columnId === column.id ? ARIA_SORT[sort.direction] : undefined}
                className={cx(className, styles.header)}
              >
                {onSortChange ? (
                  <button
                    type="button"
                    className={cx(styles.label, styles.sortable)}
                    onClick={() => {
                      onSortChange(nextSort(sort, column.id));
                    }}
                  >
                    <HeaderLabel column={column} />
                  </button>
                ) : (
                  <div className={styles.label}>
                    <HeaderLabel column={column} />
                  </div>
                )}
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

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

/** Title over its type; the ▼ / ▲ is drawn by CSS from the header's `aria-sort`. */
function HeaderLabel({ column }: { column: Column }) {
  return (
    <>
      <span className={styles.title}>{column.title}</span>{' '}
      <span className={styles.type}>{column.type}</span>
      <span className={styles.arrow} />
    </>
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
