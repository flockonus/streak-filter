import { memo, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Column, DropdownSet, Row } from '../../core/index.js';
import { cx } from '../cx.js';
import { MailIcon } from '../icons/MailIcon.js';
import { toneStyle } from '../tone.js';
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
 * `data-column` let `Table` find a clicked cell from one listener rather than one per cell;
 * `data-opens-empty` lets an empty dropdown cell open too.
 */
export const TableRow = memo(function TableRow({ row, cells, openColumn, actions }: TableRowProps) {
  return (
    <tr data-row={row.id}>
      {cells.map(({ column, format, className }) => {
        const text = format(row.values[column.id]);
        const isDropdown = column.type === 'dropdown';
        const isOpen = (text !== null || isDropdown) && openColumn === column.id;
        const { addFilter } = actions;
        const onAddFilter =
          addFilter && text !== null && column.type !== 'number' && column.type !== 'date'
            ? () => {
                addFilter(column.id, text);
              }
            : undefined;
        return (
          <td
            key={column.id}
            data-column={column.id}
            data-opens-empty={isDropdown ? '' : undefined}
            className={cx(className, isOpen && styles.open)}
          >
            {text !== null && cellContent(column, text)}
            {isOpen && isDropdown && (
              <DropdownCell
                value={text}
                set={column.set}
                label={column.title}
                onClose={actions.close}
                onAddFilter={onAddFilter}
              />
            )}
            {isOpen && !isDropdown && text !== null && (
              <ExpandedCell
                text={text}
                label={column.title}
                email={column.type === 'email'}
                onClose={actions.close}
                onAddFilter={onAddFilter}
              />
            )}
          </td>
        );
      })}
    </tr>
  );
});

/**
 * A cell's text as shown: dates and emails as chips (an email's with ✉ before it), a dropdown's
 * value as a pill in its option's colour. Plain text otherwise. Also used by group headers.
 */
export function cellContent(column: Column, text: string): ReactNode {
  switch (column.type) {
    case 'date':
      return <span className={styles.chip}>{text}</span>;
    case 'email':
      return (
        <span className={cx(styles.chip, styles.emailChip)}>
          <MailIcon />
          <span className={styles.chipText}>{text}</span>
        </span>
      );
    case 'dropdown':
      return (
        <span className={cx(styles.chip, styles.pill)} style={toneStyle(column.set, text)}>
          {text}
        </span>
      );
    case 'text':
    case 'number':
      return text;
  }
}

interface ExpandedCellProps {
  text: string;
  /** The column's title. */
  label: string;
  /** The text is an email address: ✉ before it writes to it. */
  email: boolean;
  onClose: () => void;
  onAddFilter: (() => void) | undefined;
}

/**
 * The whole value, over the cell: a read-only field (select, copy) as wide as its text, up to
 * twice the column, wrapping onto as many lines as it needs. Escape closes it.
 */
function ExpandedCell({ text, label, email, onClose, onAddFilter }: ExpandedCellProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    field.current?.focus({ preventScroll: true });
  }, []);

  return (
    <span className={styles.expanded}>
      {email && <MailLink address={text} />}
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
      {onAddFilter && <AddFilter label={label} value={text} onClick={onAddFilter} />}
    </span>
  );
}

/**
 * ✉: a new message to `address`, opened in a new tab, so a webmail handler doesn't replace the
 * pipeline (a desktop mail app leaves the tab blank and closes it).
 */
function MailLink({ address }: { address: string }) {
  return (
    <a
      href={mailtoHref(address)}
      target="_blank"
      rel="noopener noreferrer"
      title="Send email"
      aria-label={`Email ${address}`}
      className={styles.mailLink}
    >
      <MailIcon />
    </a>
  );
}

/** `mailto:` with the address percent-encoded, so a stray `?` or `&` can't add headers; `@` kept. */
function mailtoHref(address: string): string {
  return `mailto:${encodeURIComponent(address.trim()).replaceAll('%40', '@')}`;
}

interface DropdownCellProps {
  /** The cell's value; `null` when empty. */
  value: string | null;
  set: DropdownSet;
  /** The column's title. */
  label: string;
  onClose: () => void;
  onAddFilter: (() => void) | undefined;
}

/**
 * A dropdown cell's set: every option, the cell's value marked (✓), with ➕ beside it. A value
 * that isn't in the set is still shown, first, marked as a stray. Read-only, like the table: a
 * `listbox` showing its selection, so it reads as "Status, In progress, selected, 3 of 5".
 * Escape closes it.
 *
 * ➕ can't sit inside an option (their content is presentational), so it's the listbox's sibling
 * and lines up with the marked option through shared grid rows (CSS subgrid).
 */
function DropdownCell({ value, set, label, onClose, onAddFilter }: DropdownCellProps) {
  const id = useId();
  const list = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    list.current?.focus({ preventScroll: true });
  }, []);

  const stray = value !== null && !set.options.includes(value);
  const options = stray ? [value, ...set.options] : set.options;
  const current = value === null ? -1 : options.indexOf(value);

  return (
    <span className={cx(styles.expanded, styles.expandedOptions)}>
      <span
        ref={list}
        role="listbox"
        tabIndex={-1}
        aria-label={`${label} (${set.name})`}
        aria-readonly="true"
        aria-activedescendant={current < 0 ? undefined : `${id}-${String(current)}`}
        className={styles.options}
        style={{ gridRow: `1 / span ${String(options.length)}` }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          onClose();
        }}
      >
        {options.map((option, index) => (
          <span
            key={option}
            id={`${id}-${String(index)}`}
            role="option"
            aria-selected={index === current}
            title={stray && index === 0 ? `Not in ${set.name}` : undefined}
            className={cx(styles.option, stray && index === 0 && styles.stray)}
          >
            {option}
          </span>
        ))}
      </span>
      {onAddFilter && value !== null && (
        <AddFilter
          label={label}
          value={value}
          onClick={onAddFilter}
          style={{ gridRow: current + 1 }}
        />
      )}
    </span>
  );
}

interface AddFilterProps {
  /** The column's title. */
  label: string;
  value: string;
  onClick: () => void;
  style?: CSSProperties | undefined;
}

/** ➕: filter by this cell's value. */
function AddFilter({ label, value, onClick, style }: AddFilterProps) {
  return (
    <button
      type="button"
      title="Add to filter"
      aria-label={`Add ${label}: ${value} to filter`}
      className={styles.addFilter}
      style={style}
      onClick={onClick}
    >
      <span aria-hidden="true">➕</span>
    </button>
  );
}
