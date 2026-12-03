import type { ReactNode } from 'react';
import { takesValue, type Column, type FilterOperator } from '../../core/index.js';
import type { Part } from './barState.js';
import { OPERATOR_LABELS, Segment, SegmentSlot } from './Segment.js';

export interface FilterParts {
  column: Column | null;
  operator: FilterOperator;
  value: string;
}

export interface ChipPartsProps {
  parts: FilterParts;
  /** The part shown as the live input, or null for a committed chip (all text). */
  active: Part | null;
  /** The input (plus its suggestion list) to place in the active part. */
  input?: ReactNode;
  /** Let the input take the remaining width (the trailing draft). */
  grow?: boolean;
  onEdit: (part: Part, caret: number | 'end') => void;
}

const PARTS: readonly Part[] = ['column', 'operator', 'value'];

/** Column, operator and value in order; each is text you can click into, or the input. */
export function ChipParts({ parts, active, input, grow = false, onEdit }: ChipPartsProps) {
  // Until a column is chosen there is nothing to show but the column input; `$SET` / `$NONE`
  // have no value.
  const shown = !parts.column
    ? PARTS.slice(0, 1)
    : takesValue(parts.operator)
      ? PARTS
      : PARTS.slice(0, 2);

  return shown.map((part) => {
    if (part === active) {
      return (
        <SegmentSlot key={part} part={part} operator={parts.operator} grow={grow}>
          {input}
        </SegmentSlot>
      );
    }
    const text = partText(parts, part);
    if (!text) return null;
    return (
      <Segment
        key={part}
        part={part}
        text={text}
        title={part === 'operator' ? OPERATOR_LABELS[parts.operator] : undefined}
        onEdit={(caret) => {
          onEdit(part, caret);
        }}
      />
    );
  });
}

export function partText({ column, operator, value }: FilterParts, part: Part): string {
  if (part === 'column') return column?.title ?? '';
  return part === 'operator' ? operator : value;
}

/** Spoken form, e.g. "Status is In progress". */
export function describe({ column, operator, value }: FilterParts): string {
  return `${column?.title ?? ''} ${OPERATOR_LABELS[operator]} ${value}`.trim();
}
