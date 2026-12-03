import { memo, useLayoutEffect, useRef } from 'react';
import type { Column, Row } from '../../core/index.js';
import { cx } from '../cx.js';
import type { CellFormatter } from './formatCell.js';
import styles from './Table.module.css';

export interface CellSpec {
  column: Column;
  format: CellFormatter;
  className: string;
}

/** What an open cell can do; one stable object for every row, so memoised rows stay put. */
export interface CellActions {
  close: () => void;
  /** Present when the host takes filters from cells (`Table`'s `onAddFilter`). */
  addFilter: ((columnId: string, value: string) => void) | undefined;
}

interface TableRowProps {
  row: Row;
  cells: readonly CellSpec[];
  /** The id of this row's open column; `undefined` for every other row, so memo holds. */
  openColumn: string | undefined;
  actions: CellActions;
}

/**
 * Memoised: when filter results stream in, only the appended rows render. `data-row` and
 * `data-column` let `Table` find a clicked cell from one listener rather than one per cell.
 */
export const TableRow = memo(function TableRow({ row, cells, openColumn, actions }: TableRowProps) {
  return (
    <tr data-row={row.id}>
      {cells.map(({ column, format, className }) => {
        const value = row.values[column.id];
        const text = format(value);
        const isOpen = text !== null && openColumn === column.id;
        const { addFilter } = actions;
        return (
          <td
            key={column.id}
            data-column={column.id}
            className={cx(className, isOpen && styles.open)}
          >
            {text}
            {isOpen && (
              <ExpandedCell
                text={text}
                label={column.title}
                onClose={actions.close}
                onAddFilter={
                  addFilter && column.type === 'text'
                    ? () => {
                        addFilter(column.id, String(value));
                      }
                    : undefined
                }
              />
            )}
          </td>
        );
      })}
    </tr>
  );
});

interface ExpandedCellProps {
  text: string;
  /** The column's title. */
  label: string;
  onClose: () => void;
  onAddFilter: (() => void) | undefined;
}

/**
 * The whole value, over the cell: a read-only field (select, copy) as wide as its text, up to
 * twice the column, wrapping onto as many lines as it needs. Escape closes it.
 */
function ExpandedCell({ text, label, onClose, onAddFilter }: ExpandedCellProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    field.current?.focus({ preventScroll: true });
  }, []);

  return (
    <span className={styles.expanded}>
      <textarea
        ref={field}
        readOnly
        rows={1}
        value={text}
        aria-label={label}
        className={styles.expandedText}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          onClose();
        }}
      />
      {onAddFilter && (
        <button
          type="button"
          title="Add to filter"
          aria-label={`Add ${label}: ${text} to filter`}
          className={styles.addFilter}
          onClick={onAddFilter}
        >
          <span aria-hidden="true">➕</span>
        </button>
      )}
    </span>
  );
}
