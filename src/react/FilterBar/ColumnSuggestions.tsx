import { useEffect, useRef } from 'react';
import type { ColumnMatch } from '../../core/index.js';
import styles from './ColumnSuggestions.module.css';

export interface ColumnSuggestionsProps {
  id: string;
  matches: readonly ColumnMatch[];
  /** Index of the highlighted option; the input points at it via `aria-activedescendant`. */
  active: number;
  onHover: (index: number) => void;
  onPick: (match: ColumnMatch) => void;
}

export const optionId = (listId: string, index: number) => `${listId}-${index}`;

/**
 * Listbox half of the column combobox. Focus never leaves the input, so options are only
 * reachable by pointer here; keyboard handling lives with the input in FilterBar.
 */
export function ColumnSuggestions({
  id,
  matches,
  active,
  onHover,
  onPick,
}: ColumnSuggestionsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <div ref={listRef} id={id} role="listbox" aria-label="Columns" className={styles.root}>
      {matches.map((match, index) => (
        <div
          key={match.column.id}
          id={optionId(id, index)}
          role="option"
          aria-selected={index === active}
          // Never a tab stop: the input stays focused and points here via aria-activedescendant.
          tabIndex={-1}
          className={styles.option}
          // mousedown, not click: the input must keep focus.
          onMouseDown={(event) => {
            event.preventDefault();
            onPick(match);
          }}
          onMouseMove={() => {
            onHover(index);
          }}
        >
          <Highlighted match={match} />
        </div>
      ))}
    </div>
  );
}

function Highlighted({ match: { column, start, end } }: { match: ColumnMatch }) {
  if (start === end) return column.title;
  return (
    <>
      {column.title.slice(0, start)}
      <mark className={styles.mark}>{column.title.slice(start, end)}</mark>
      {column.title.slice(end)}
    </>
  );
}
