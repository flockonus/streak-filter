import { FilterBar, Table } from 'streak-filter';
import styles from './App.module.css';
import { columns, rows } from './data';

export function App() {
  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <FilterBar columns={columns} />
        <Table columns={columns} rows={rows} className={styles.table} />
      </div>
    </main>
  );
}
