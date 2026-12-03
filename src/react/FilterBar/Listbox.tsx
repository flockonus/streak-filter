import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Listbox.module.css';

export interface ListboxProps<T> {
  id: string;
  /** Accessible name, e.g. "Columns". */
  label: string;
  items: readonly T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  /** Index of the highlighted option; the input points at it via `aria-activedescendant`. */
  active: number;
  onHover: (index: number) => void;
  onPick: (item: T) => void;
}

export const optionId = (listId: string, index: number) => `${listId}-${index}`;

/**
 * Popup half of a combobox (columns, operators). Focus never leaves the input, so options are
 * only reachable by pointer here; keyboard handling lives with the input in FilterBar.
 */
export function Listbox<T>({
  id,
  label,
  items,
  getKey,
  renderItem,
  active,
  onHover,
  onPick,
}: ListboxProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <div ref={listRef} id={id} role="listbox" aria-label={label} className={styles.root}>
      {items.map((item, index) => (
        <div
          key={getKey(item)}
          id={optionId(id, index)}
          role="option"
          aria-selected={index === active}
          // Never a tab stop: the input stays focused and points here via aria-activedescendant.
          tabIndex={-1}
          className={styles.option}
          // mousedown, not click: the input must keep focus.
          onMouseDown={(event) => {
            event.preventDefault();
            onPick(item);
          }}
          onMouseMove={() => {
            onHover(index);
          }}
        >
          {renderItem(item)}
        </div>
      ))}
    </div>
  );
}
