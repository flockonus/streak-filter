import { cx } from '../cx.js';
import styles from './FilterBar.module.css';

export interface FilterBarProps {
  /** Extra class on the root element — the escape hatch for host styling. */
  className?: string | undefined;
}

/** Placeholder shell: the query-bar UI lands in a later PR. */
export function FilterBar({ className }: FilterBarProps) {
  return (
    <div role="search" aria-label="Filter boxes" className={cx(styles.root, className)}>
      <span className={styles.placeholder}>Filter…</span>
    </div>
  );
}
