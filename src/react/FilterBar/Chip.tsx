import type { ReactNode } from 'react';
import styles from './Chip.module.css';

export interface ChipProps {
  /** Spoken summary, e.g. "Status is In progress". */
  label: string;
  /** Reopened for editing: not applied until committed. */
  editing: boolean;
  /** Selected by Backspace: the next Backspace removes it. */
  selected?: boolean;
  /** Knocked out by a conflicting filter: falls away, then `onLeft` drops it. */
  leaving?: boolean;
  onLeft?: () => void;
  onRemove: () => void;
  /** The chip's parts: segments, or the live draft while editing. */
  children: ReactNode;
}

/** A `[column, operator, value]` filter in the bar, with a remove button. */
export function Chip({
  label,
  editing,
  selected = false,
  leaving = false,
  onLeft,
  onRemove,
  children,
}: ChipProps) {
  return (
    <span
      role="group"
      aria-label={label}
      className={styles.root}
      data-editing={editing || undefined}
      data-selected={selected || undefined}
      data-leaving={leaving || undefined}
      aria-hidden={leaving || undefined}
      onAnimationEnd={leaving ? onLeft : undefined}
    >
      {children}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Remove filter ${label}`}
        className={styles.remove}
        onMouseDown={(event) => {
          event.preventDefault(); // keep focus in the bar
        }}
        onClick={onRemove}
      >
        ×
      </button>
    </span>
  );
}
