import { FilterBar, Table } from 'streak-filter';
import type { Filter } from 'streak-filter/core';
import styles from './App.module.css';
import { columns, rows } from './data';

/** A couple of chips to start with, so editing in place can be tried right away. */
const defaultFilters: Filter[] = [
  { columnId: 'status', operator: ':', value: 'In progress' },
  { columnId: 'budget', operator: '>', value: '20000000' },
];

export function App() {
  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <FilterBar columns={columns} defaultFilters={defaultFilters} />
        <Table columns={columns} rows={rows} className={styles.table} />
      </div>
    </main>
  );
}
