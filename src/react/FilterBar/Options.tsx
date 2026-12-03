import type { ColumnMatch, FilterOperator } from '../../core/index.js';
import { OPERATOR_LABELS } from './Segment.js';
import styles from './Options.module.css';

/** A column title with the matched span emphasised. */
export function ColumnOption({ match: { column, start, end } }: { match: ColumnMatch }) {
  if (start === end) return column.title;
  return (
    <>
      {column.title.slice(0, start)}
      <mark className={styles.mark}>{column.title.slice(start, end)}</mark>
      {column.title.slice(end)}
    </>
  );
}

/** The symbol you'd type, then what it means: `>  more than`. */
export function OperatorOption({ operator }: { operator: FilterOperator }) {
  return (
    <>
      <span className={styles.symbol}>{operator}</span>
      {OPERATOR_LABELS[operator]}
    </>
  );
}
