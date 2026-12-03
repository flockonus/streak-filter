import { memo, useMemo } from 'react';
import {
  cellKey,
  nextSort,
  type CellKey,
  type Column,
  type Row,
  type Sort,
} from '../../core/index.js';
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
  /**
   * Column id to group by: each run of rows with the same value gets a sub-header with that
   * value and its row count. `rows` must already be grouped; pass `useFilteredRows().groupBy`.
   */
  groupBy?: string | null | undefined;
  /** Extra class on the root (the scroll container) — size it from the host layout. */
  className?: string | undefined;
}

/**
 * Spreadsheet-like view. The root is the scroll container; the header row stays pinned while
 * rows scroll natively (both axes, so wide pipelines work).
 */
export function Table({
  columns,
  rows,
  locale,
  sort = null,
  onSortChange,
  groupBy = null,
  className,
}: TableProps) {
  const cells = useMemo(
    (): CellSpec[] =>
      columns.map((column) => ({
        column,
        format: createCellFormatter(column, locale),
        className: cx(styles.cell, column.type === 'number' && styles.numeric),
      })),
    [columns, locale],
  );
  const groupCell = cells.find(({ column }) => column.id === groupBy);
  const groups = useMemo(
    () => (groupCell ? groupRuns(rows, groupCell.column) : null),
    [rows, groupCell],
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
        {groups && groupCell ? (
          groups.map((group) => (
            <tbody key={group.key}>
              <tr>
                <th scope="rowgroup" colSpan={cells.length} className={styles.group}>
                  <GroupLabel
                    text={groupCell.format(group.value)}
                    count={group.rows.length.toLocaleString(locale)}
                  />
                </th>
              </tr>
              {group.rows.map((row) => (
                <TableRow key={row.id} row={row} cells={cells} />
              ))}
            </tbody>
          ))
        ) : (
          <tbody>
            {rows.map((row) => (
              <TableRow key={row.id} row={row} cells={cells} />
            ))}
          </tbody>
        )}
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

/** The group of empty cells, styled like any other. */
const EMPTY_GROUP = '((NONE))';

function GroupLabel({ text, count }: { text: string | null; count: string }) {
  return (
    <span className={styles.groupLabel}>
      {text ?? EMPTY_GROUP}
      <span className={styles.groupCount}>{count}</span>
    </span>
  );
}

interface Group {
  /** React key: the group's value as text. */
  key: string;
  /** The first row's cell, shown in the sub-header. */
  value: Row['values'][string];
  rows: Row[];
}

/**
 * Splits `rows` into runs of equal `cellKey` (the engine's grouping rule). Rows come grouped
 * from the Worker, so each value is one run; a repeated run still gets a unique key.
 */
function groupRuns(rows: readonly Row[], column: Column): Group[] {
  const groups: Group[] = [];
  const seen = new Map<string, number>();
  let last: Group | undefined;
  let lastKey: CellKey | null = null;
  for (const row of rows) {
    const value = row.values[column.id];
    const key = cellKey(column, value);
    if (!last || key !== lastKey) {
      const text = key === null ? '' : `${typeof key}:${String(key)}`;
      const repeat = seen.get(text) ?? 0;
      seen.set(text, repeat + 1);
      last = { key: repeat ? `${text}#${repeat}` : text, value, rows: [] };
      lastKey = key;
      groups.push(last);
    }
    last.rows.push(row);
  }
  return groups;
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
