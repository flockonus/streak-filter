import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  groupRows,
  groupsOnPage,
  nextSort,
  pageRange,
  type Column,
  type Filter,
  type Row,
  type RowGroup,
  type Sort,
} from '../../core/index.js';
import { cx } from '../cx.js';
import { createCellFormatter } from './formatCell.js';
import styles from './Table.module.css';
import { cellContent, TableRow, type CellActions, type CellSpec } from './TableRow.js';
import { useOpenCell } from './useOpenCell.js';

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
  /**
   * Rows per page. Only that many rows are drawn, which keeps sorting, grouping and streaming
   * results cheap on large pipelines. Absent: every row is drawn. Pair with `Pager`.
   */
  pageSize?: number | undefined;
  /** The page shown, 0-based; past the last page shows the last page. Defaults to 0. */
  page?: number | undefined;
  /**
   * Asked for when the table moves to another page itself: a group collapsed from a later page
   * ("continued") folds back to the page it starts on, and the table follows it there.
   */
  onPageChange?: ((page: number) => void) | undefined;
  /**
   * Ids of the collapsed groups (`groupId` from core, i.e. by value, so they stay collapsed
   * through new filters and sorts). A collapsed group shows its header only, and its rows don't
   * count towards pages: give `Pager` `groupRows(…).shown` as its total.
   */
  collapsedGroups?: readonly string[] | undefined;
  /** Makes group headers toggles: a click collapses or expands that group. */
  onCollapsedGroupsChange?: ((ids: readonly string[]) => void) | undefined;
  /**
   * Adds ➕ to an open text or dropdown cell: asks for an "equals" filter on its value. Usually feeds
   * `FilterBar`'s `addFilter`, so the filter shows as a chip like a typed one.
   */
  onAddFilter?: ((filter: Filter) => void) | undefined;
  /** Extra class on the root (the scroll container) — size it from the host layout. */
  className?: string | undefined;
}

/**
 * Spreadsheet-like view. The root is the scroll container; the header row stays pinned while
 * rows scroll natively (both axes, so wide pipelines work).
 *
 * With `pageSize`, only the rows of `page` are drawn. Groups are still worked out over all of
 * `rows`, so a group's count is its full size, and a group cut by a page break shows its header
 * again, marked "continued", at the top of the next page.
 *
 * Group headers of expanded groups stick under the column headers while their rows scroll by.
 *
 * Columns have fixed widths by type (`--sf-column-width-*`); what doesn't fit ends in "…".
 * Clicking a cell opens its whole value over it (one at a time), with ➕ to filter by it. A
 * dropdown cell opens its set's options instead, its value marked, even when empty.
 */
export function Table({
  columns,
  rows,
  locale,
  sort = null,
  onSortChange,
  groupBy = null,
  pageSize,
  page = 0,
  onPageChange,
  collapsedGroups = NONE_COLLAPSED,
  onCollapsedGroupsChange,
  onAddFilter,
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
  const grouped = useMemo(
    () => (groupCell ? groupRows(rows, groupCell.column, collapsedGroups) : null),
    [rows, groupCell, collapsedGroups],
  );
  const shown = grouped ? grouped.shown : rows.length;
  const range = pageSize ? pageRange(page, pageSize, shown) : null;
  const { start, end } = range ?? { start: 0, end: shown };

  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLTableSectionElement>(null);

  const { open, close } = useOpenCell(root);
  // The latest `onAddFilter`, behind one stable function, so rows needn't re-render for it.
  const addFilterRef = useRef(onAddFilter);
  useLayoutEffect(() => {
    addFilterRef.current = onAddFilter;
  });
  const canAddFilter = onAddFilter !== undefined;
  const actions = useMemo(
    (): CellActions => ({
      close,
      addFilter: canAddFilter
        ? (columnId, value) => addFilterRef.current?.({ columnId, operator: ':', value })
        : undefined,
    }),
    [close, canAddFilter],
  );
  const row = (each: Row) => (
    <TableRow
      key={each.id}
      row={each}
      cells={cells}
      openColumn={open?.rowId === each.id ? open.columnId : undefined}
      actions={actions}
    />
  );

  // A new page starts at its top, as a new document would.
  useLayoutEffect(() => {
    if (root.current) root.current.scrollTop = 0;
  }, [start]);

  // Group headers stick right under the column headers, whose height depends on fonts and on
  // the host's styles: measure it.
  useLayoutEffect(() => {
    const box = root.current;
    const thead = head.current;
    if (!box || !thead || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      box.style.setProperty('--_head-height', `${thead.offsetHeight}px`);
    });
    observer.observe(thead);
    return () => {
      observer.disconnect();
    };
  }, []);

  // After a toggle, keep its header in view: collapsing a long group would otherwise leave you
  // far below it, among the next groups.
  const reveal = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = reveal.current;
    reveal.current = null;
    if (key === null || !root.current || !head.current) return;
    const header = [...root.current.querySelectorAll<HTMLElement>('[data-group]')].find(
      (element) => element.dataset.group === key,
    );
    if (header) showUnder(root.current, head.current, header);
  });

  function toggle(group: RowGroup) {
    if (!onCollapsedGroupsChange) return;
    onCollapsedGroupsChange(
      group.collapsed
        ? collapsedGroups.filter((id) => id !== group.id)
        : [...collapsedGroups, group.id],
    );
    // Only the rows after a header come and go, so it keeps its place among the shown rows. A
    // header clicked as "continued" is on a later page than that place: follow it back.
    if (pageSize && range) {
      const target = Math.floor(group.start / pageSize);
      if (target !== range.page) onPageChange?.(target);
    }
    reveal.current = group.key;
  }

  return (
    <div ref={root} className={cx(styles.root, className)}>
      <table className={styles.table}>
        <colgroup>
          {cells.map(({ column }) => (
            <col key={column.id} className={styles[column.type]} />
          ))}
        </colgroup>
        <thead ref={head}>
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
        {grouped && groupCell ? (
          groupsOnPage(grouped, start, end).map(({ group, rows: onPage, continued }) => (
            <tbody key={group.key}>
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={cells.length}
                  data-group={group.key}
                  className={cx(styles.group, !group.collapsed && styles.stuck)}
                >
                  <GroupHeader
                    value={groupValue(groupCell, group.value)}
                    count={group.rows.length.toLocaleString(locale)}
                    continued={continued}
                    collapsed={group.collapsed}
                    onToggle={
                      onCollapsedGroupsChange
                        ? () => {
                            toggle(group);
                          }
                        : undefined
                    }
                  />
                </th>
              </tr>
              {onPage.map(row)}
            </tbody>
          ))
        ) : (
          <tbody>{rows.slice(start, end).map(row)}</tbody>
        )}
      </table>
    </div>
  );
}

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

/**
 * Title over its type (a dropdown's with its set: `dropdown: construction-status`); the ▼ / ▲ is
 * drawn by CSS from the header's `aria-sort`.
 */
function HeaderLabel({ column }: { column: Column }) {
  return (
    <>
      <span className={styles.title}>{column.title}</span>{' '}
      <span className={styles.type}>
        {column.type === 'dropdown' ? `dropdown: ${column.set.name}` : column.type}
      </span>
      <span className={styles.arrow} />
    </>
  );
}

/** The group of empty cells, styled like any other. */
const EMPTY_GROUP = '((NONE))';

/** A group header's value, shown as its cells show it. */
function groupValue({ column, format }: CellSpec, value: RowGroup['value']): ReactNode {
  const text = format(value ?? null);
  return text === null ? EMPTY_GROUP : cellContent(column, text);
}

const NONE_COLLAPSED: readonly string[] = [];

interface GroupHeaderProps {
  value: ReactNode;
  /** The group's full size, on every page it spans. */
  count: string;
  /** The group started on an earlier page. */
  continued: boolean;
  collapsed: boolean;
  /** Makes the header a toggle; ▷ expanded, ▶ collapsed (drawn by CSS from `aria-expanded`). */
  onToggle: (() => void) | undefined;
}

function GroupHeader({ value, count, continued, collapsed, onToggle }: GroupHeaderProps) {
  const label = (
    <span className={styles.groupLabel}>
      {onToggle && <span className={styles.groupArrow} />}
      {value}
      <span className={styles.groupCount}>
        {count}
        {continued && ' · continued'}
      </span>
    </span>
  );
  if (!onToggle) return <div className={styles.groupRow}>{label}</div>;
  return (
    <button
      type="button"
      aria-expanded={!collapsed}
      className={cx(styles.groupRow, styles.groupToggle)}
      onClick={onToggle}
    >
      {label}
    </button>
  );
}

/** Scrolls `root` so `row` sits right under the column headers, unless it's in view already. */
function showUnder(root: HTMLElement, head: HTMLElement, row: HTMLElement) {
  const top = row.getBoundingClientRect().top;
  // Not `head`'s own box: the <thead> scrolls away, only its cells stick.
  const line = root.getBoundingClientRect().top + head.offsetHeight;
  const lowest = root.getBoundingClientRect().bottom - row.offsetHeight;
  if (top < line || top > lowest) root.scrollTop += top - line;
}
