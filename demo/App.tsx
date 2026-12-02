import { useState } from 'react';
import { FilterBar, GroupBar, Table, useFilteredRows } from 'streak-filter';
import type { Filter, Sort } from 'streak-filter/core';
import styles from './App.module.css';
import { columns } from './data';
import { useDemoRows, type DemoRows } from './useDemoRows';

export function App() {
  const data = useDemoRows();
  const [filters, setFilters] = useState<Filter[]>([]);
  const [sort, setSort] = useState<Sort | null>(null);
  const [groupBy, setGroupBy] = useState<string | null>(null);
  const visible = useFilteredRows({ columns, rows: data.rows, filters, sort, groupBy });

  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <FilterBar columns={columns} onChange={setFilters} busy={visible.filtering} />
        <GroupBar columns={columns} value={groupBy} onChange={setGroupBy} />
        <Table
          columns={columns}
          rows={visible.rows}
          sort={sort}
          onSortChange={setSort}
          groupBy={visible.groupBy}
          className={styles.table}
        />
        <p className={styles.footer} aria-live="polite">
          {summary(data, visible.rows.length)}
        </p>
      </div>
    </main>
  );
}

function summary({ status, file, rows }: DemoRows, shown: number): string {
  if (status === 'loading') return `Loading ${file ?? ''}…`;
  const count = `${shown.toLocaleString()} of ${rows.length.toLocaleString()} rows`;
  return status === 'failed'
    ? `Couldn't load ${file ?? ''}; showing the built-in ${count}.`
    : count;
}
