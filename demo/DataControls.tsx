import type { ReactNode } from 'react';
import type { DemoDataset } from './useDemoDataset';
import styles from './DataControls.module.css';

/** Rows added or removed per click. */
export const STEP = 1000;

interface DataControlsProps {
  dataset: DemoDataset;
  /** Rows taken from the dataset; 0 shows the hand-written rows only. */
  count: number;
  /** How many rows are shown now. */
  shown: number;
  onCountChange: (count: number) => void;
}

/** Debugging aid under the table: grow or shrink the pipeline 1,000 rows at a time. */
export function DataControls({ dataset, count, shown, onCountChange }: DataControlsProps) {
  const available = dataset.rows.length;
  const canAdd = dataset.status === 'ready' && count < available;
  const canRemove = count > 0;

  return (
    <div role="group" aria-label="Demo data" className={styles.root}>
      <span className={styles.status} aria-live="polite">
        {statusText(dataset, shown)}
      </span>
      <ControlButton
        disabled={!canRemove}
        onClick={() => {
          onCountChange(Math.max(0, count - STEP));
        }}
      >
        <span aria-hidden="true">−</span> Remove {STEP.toLocaleString()}
      </ControlButton>
      <ControlButton
        primary
        disabled={!canAdd}
        reason={dataset.status === 'loading' ? 'Still loading the rows' : undefined}
        onClick={() => {
          onCountChange(Math.min(available, count + STEP));
        }}
      >
        <span aria-hidden="true">+</span> Add {STEP.toLocaleString()}
      </ControlButton>
    </div>
  );
}

function statusText({ status, rows }: DemoDataset, shown: number): string {
  const count = shown.toLocaleString();
  if (status === 'loading') return `${count} rows · loading more…`;
  if (status === 'failed') return `${count} rows · couldn't load more`;
  return `${count} of ${rows.length.toLocaleString()} rows`;
}

interface ControlButtonProps {
  primary?: boolean;
  disabled: boolean;
  /** Why it's disabled, as a tooltip. */
  reason?: string | undefined;
  onClick: () => void;
  children: ReactNode;
}

/** `aria-disabled`, as in the pager: clicking up to the limit mustn't drop keyboard focus. */
function ControlButton({ primary, disabled, reason, onClick, children }: ControlButtonProps) {
  return (
    <button
      type="button"
      aria-disabled={disabled}
      title={disabled ? reason : undefined}
      className={primary ? `${styles.button} ${styles.primary}` : styles.button}
      onClick={() => {
        if (!disabled) onClick();
      }}
    >
      {children}
    </button>
  );
}
