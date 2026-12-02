import { useState } from 'react';
import { FilterBar, Table, useFilteredRows } from 'streak-filter';
import type { Filter } from 'streak-filter/core';
import styles from './App.module.css';
import { columns } from './data';
import { useDemoRows, type DemoRows } from './useDemoRows';

export function App() {
  const data = useDemoRows();
  const [filters, setFilters] = useState<Filter[]>([]);
  const visible = useFilteredRows({ columns, rows: data.rows, filters });

  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <FilterBar columns={columns} onChange={setFilters} busy={visible.filtering} />
        <Table columns={columns} rows={visible.rows} className={styles.table} />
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
