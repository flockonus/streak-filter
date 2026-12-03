import { Profiler, useEffect, useMemo, useRef, useState } from 'react';
import {
  FilterBar,
  GroupBar,
  Pager,
  StageBar,
  Table,
  useFilteredRows,
  type FilterBarHandle,
} from 'streak-filter';
import { groupRows, type Filter, type Sort } from 'streak-filter/core';
import styles from './App.module.css';
import { DataControls } from './DataControls';
import { columns, rows as handWritten, statusColumn } from './data';
import { onTableRender, settled, startInteraction } from './perfLog';
import { useDemoDataset } from './useDemoDataset';

/** Rows drawn at a time: enough to scroll through, few enough to redraw in a frame. */
const PAGE_SIZE = 100;

export function App() {
  const dataset = useDemoDataset();
  /** Rows taken from the dataset, 1,000 at a time; 0 shows the hand-written rows only. */
  const [count, setCount] = useState(0);
  const rows = useMemo(
    () => (count === 0 ? handWritten : dataset.rows.slice(0, count)),
    [count, dataset.rows],
  );
  const [filters, setFilters] = useState<Filter[]>([]);
  /** A cell's ➕ and a stage add their filter through the bar, so it shows as a chip like a typed one. */
  const filterBar = useRef<FilterBarHandle>(null);
  const [sort, setSort] = useState<Sort | null>(null);
  const [groupBy, setGroupBy] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  /** Group ids (by value), so groups stay collapsed through new filters and sorts. */
  const [collapsed, setCollapsed] = useState<readonly string[]>([]);
  const visible = useFilteredRows({ columns, rows, filters, sort, groupBy });

  // Pages count the rows shown: collapsed groups' rows don't take any.
  const groupColumn = columns.find((column) => column.id === visible.groupBy);
  const shown = useMemo(
    () =>
      groupColumn ? groupRows(visible.rows, groupColumn, collapsed).shown : visible.rows.length,
    [visible.rows, groupColumn, collapsed],
  );

  // Timing: each change below starts an interaction; it's logged once results are complete and
  // painted. Runs after every commit, cheap when nothing is being timed.
  useEffect(() => {
    if (!visible.filtering) settled();
  });

  /** A new filter, sort or grouping is timed, and starts again from the first page. */
  function fromFirstPage<T>(set: (value: T) => void, describe: (value: T) => string) {
    return (value: T) => {
      startInteraction(describe(value));
      set(value);
      setPage(0);
    };
  }

  /** Another grouping starts with every group expanded. */
  function changeGroupBy(next: string | null) {
    startInteraction(next ? `group by ${title(next)}` : 'ungroup');
    setGroupBy(next);
    setCollapsed([]);
    setPage(0);
  }

  function changeCollapsed(next: readonly string[]) {
    const folding = next.length > collapsed.length;
    const id = folding ? next.at(-1) : collapsed.find((each) => !next.includes(each));
    startInteraction(`${folding ? 'collapse' : 'expand'} ${groupName(id ?? '')}`);
    setCollapsed(next);
  }

  function changeCount(next: number) {
    startInteraction(`${next > count ? 'add' : 'remove'} rows → ${next.toLocaleString()}`);
    setCount(next);
  }

  function changePage(next: number) {
    startInteraction(`page ${next + 1}`);
    setPage(next);
  }

  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <FilterBar
          ref={filterBar}
          columns={columns}
          onChange={fromFirstPage<Filter[]>(setFilters, describeFilters)}
          busy={visible.filtering}
        />
        <GroupBar columns={columns} value={groupBy} onChange={changeGroupBy} />
        <StageBar
          column={statusColumn}
          rows={visible.rows}
          onSelect={(option) =>
            filterBar.current?.addFilter(
              { columnId: statusColumn.id, operator: ':', value: option },
              { replace: true },
            )
          }
        />
        <Profiler id="table" onRender={onTableRender}>
          <Table
            columns={columns}
            rows={visible.rows}
            sort={sort}
            onSortChange={fromFirstPage<Sort | null>(setSort, (next) =>
              next ? `sort ${title(next.columnId)} ${next.direction}` : 'natural order',
            )}
            groupBy={visible.groupBy}
            pageSize={PAGE_SIZE}
            page={page}
            onPageChange={setPage}
            collapsedGroups={collapsed}
            onCollapsedGroupsChange={changeCollapsed}
            onAddFilter={(filter) => filterBar.current?.addFilter(filter)}
            className={styles.table}
          />
        </Profiler>
        <footer className={styles.footer}>
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={shown}
            onPageChange={changePage}
            shortcuts
          />
        </footer>
      </div>
      <DataControls
        dataset={dataset}
        count={count}
        shown={rows.length}
        onCountChange={changeCount}
      />
    </main>
  );
}

function describeFilters(filters: readonly Filter[]): string {
  if (filters.length === 0) return 'no filters';
  const each = filters.map(({ columnId, operator, value }) =>
    [title(columnId), operator, value].filter(Boolean).join(' '),
  );
  return `filter ${each.join(', ')}`;
}

/** A group id ("string:Completed") as a label, for the timing log. */
function groupName(id: string): string {
  return id.slice(id.indexOf(':') + 1) || '((NONE))';
}

function title(columnId: string): string {
  return columns.find((column) => column.id === columnId)?.title ?? columnId;
}
