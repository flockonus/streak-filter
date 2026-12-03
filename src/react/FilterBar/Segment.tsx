import type { ReactNode } from 'react';
import type { FilterOperator } from '../../core/index.js';
import type { Part } from './barState.js';
import styles from './Segment.module.css';

export const OPERATOR_LABELS: Record<FilterOperator, string> = {
  ':': 'equals',
  '>': 'more than',
  '<': 'less than',
  '~': 'contains',
  '!': 'not equal',
  $SET: 'has a value',
  $NONE: 'is empty',
};

export interface SegmentProps {
  part: Part;
  text: string;
  /** Tooltip, e.g. the operator's meaning. */
  title?: string | undefined;
  /** Called with the caret offset under the pointer, or `'end'` (keyboard / no text hit). */
  onEdit: (caret: number | 'end') => void;
}

/**
 * One part of a chip or draft — column, operator or value — shown as text. Clicking it moves the
 * input there with the caret where you clicked, so a chip edits like text.
 *
 * A real button (screen readers can activate it) but never a tab stop: keyboard users move
 * between parts and chips with ← → from the input.
 */
export function Segment({ part, text, title, onEdit }: SegmentProps) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className={styles.root}
      data-part={part}
      data-operator={part === 'operator' ? text : undefined}
      title={title}
      // Keep focus where it is; onClick moves it to the right input.
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={(event) => {
        onEdit(caretAt(event.clientX, event.clientY, event.currentTarget) ?? 'end');
      }}
    >
      {text}
    </button>
  );
}

/** Holds the live input in place of a segment, with the same spacing. */
export function SegmentSlot({
  part,
  operator,
  grow,
  children,
}: {
  part: Part;
  operator: FilterOperator;
  /** Take the remaining width (the trailing draft). */
  grow: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={styles.slot}
      data-part={part}
      data-operator={part === 'operator' ? operator : undefined}
      data-grow={grow || undefined}
    >
      {children}
    </span>
  );
}

/** Text offset under the pointer within `element`, if the pointer is over its text. */
function caretAt(x: number, y: number, element: Element): number | null {
  // Without the standard API the caret goes to the end of the part.
  if (!('caretPositionFromPoint' in document)) return null;
  const position = document.caretPositionFromPoint(x, y);
  if (!position) return null;
  const { offsetNode, offset } = position;
  return offsetNode.nodeType === Node.TEXT_NODE && element.contains(offsetNode) ? offset : null;
}
