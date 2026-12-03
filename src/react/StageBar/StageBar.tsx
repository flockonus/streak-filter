import { useMemo } from 'react';
import { countOptions, type DropdownColumn, type Row } from '../../core/index.js';
import { cx } from '../cx.js';
import { toneStyle } from '../tone.js';
import styles from './StageBar.module.css';

export interface StageBarProps {
  /** The dropdown column whose options are the stages, in order: a pipeline's status. */
  column: DropdownColumn;
  /** The rows to count; pass the filtered rows, and the counts follow the filters. */
  rows: readonly Row[];
  /**
   * Makes stages buttons: a click asks for that stage's rows. Usually feeds `FilterBar`'s
   * `addFilter` with `{ replace: true }`, so the stage's filter replaces the column's others.
   */
  onSelect?: ((option: string) => void) | undefined;
  /** BCP 47 locale for the counts. Defaults to the browser's. */
  locale?: string | undefined;
  /** Extra class on the root element — the escape hatch for host styling. */
  className?: string | undefined;
}

/**
 * A pipeline's stages as one run of arrows, left to right, each with its number of rows: where
 * the boxes stand on the way to the goal. Every option shows, so the path stays whole; a stage
 * with no rows fades. Coloured from the set's `colors` (white text on them).
 *
 * Counting is one pass over `rows`, redone when they change, so the counts move as filter
 * results stream in.
 */
export function StageBar({ column, rows, onSelect, locale, className }: StageBarProps) {
  const counts = useMemo(() => countOptions(rows, column), [rows, column]);
  const { set } = column;
  return (
    <ol aria-label={`${column.title} stages`} className={cx(styles.root, className)}>
      {set.options.map((option, index) => {
        const count = counts[index] ?? 0;
        const look = {
          className: styles.stage,
          style: toneStyle(set, option),
          'data-empty': count === 0 ? '' : undefined,
        };
        const label = (
          <>
            <span className={styles.name}>{option}</span>
            <span className={styles.count}>{count.toLocaleString(locale)}</span>
          </>
        );
        // The arrow is clipped (clip-path), which would clip a focus ring too: the <li> draws it.
        return (
          <li key={option} className={styles.item}>
            {onSelect ? (
              <button
                type="button"
                title={`Show only ${option}`}
                {...look}
                onClick={() => {
                  onSelect(option);
                }}
              >
                {label}
              </button>
            ) : (
              <span {...look}>{label}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
