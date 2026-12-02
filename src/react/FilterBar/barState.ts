import {
  availableOperators,
  type Column,
  type Filter,
  type FilterOperator,
} from '../../core/index.js';

/**
 * FilterBar state and its transitions — pure functions, no React.
 *
 * The bar holds committed chips plus one *draft* being typed. A draft is a chip-to-be with
 * three parts, edited one at a time by the input: column → operator → value.
 *
 * Two drafts can exist: the `tail` (a new filter after the last chip, always there) and an
 * `edit` (a chip reopened in place). While a chip is being edited its committed version is
 * not applied; leaving it commits the edit if complete, or restores the original.
 */

export type Part = 'column' | 'operator' | 'value';

export interface Draft {
  column: Column | null;
  /** Column-part text: the search query, or the column's title when untouched. */
  query: string;
  operator: FilterOperator;
  value: string;
  /** The part the input is editing. */
  part: Part;
}

export interface Chip {
  key: number;
  column: Column;
  operator: FilterOperator;
  value: string;
}

export interface BarState {
  chips: readonly Chip[];
  tail: Draft;
  edit: { index: number; draft: Draft } | null;
  nextKey: number;
}

export const emptyDraft: Draft = {
  column: null,
  query: '',
  operator: ':',
  value: '',
  part: 'column',
};

/** Operators of `column`'s chips, leaving out the chip at `except` (the one being edited). */
function usedOn(chips: readonly Chip[], column: Column, except: number | null): FilterOperator[] {
  return chips
    .filter((chip, i) => i !== except && chip.column.id === column.id)
    .map((chip) => chip.operator);
}

/**
 * Operators the active draft may use on `column`: those its type takes, minus `>` / `<` when
 * another chip on that column already has them (see core `availableOperators`).
 */
export function operatorsAvailable(state: BarState, column: Column): FilterOperator[] {
  return availableOperators(column.type, usedOn(state.chips, column, state.edit?.index ?? null));
}

function allows(state: BarState, column: Column, operator: FilterOperator): boolean {
  return operatorsAvailable(state, column).includes(operator);
}

/**
 * Filters on unknown columns, with an operator their column can't take, or repeating a `>` / `<`
 * already on that column, are dropped.
 */
export function initialState(columns: readonly Column[], filters: readonly Filter[]): BarState {
  const byId = new Map(columns.map((column) => [column.id, column]));
  const chips: Chip[] = [];
  for (const { columnId, operator, value } of filters) {
    const column = byId.get(columnId);
    if (!column) continue;
    if (availableOperators(column.type, usedOn(chips, column, null)).includes(operator)) {
      chips.push({ key: chips.length, column, operator, value });
    }
  }
  return { chips, tail: emptyDraft, edit: null, nextKey: chips.length };
}

/** The draft the user is typing in: the edited chip if any, else the tail. */
export function activeDraft(state: BarState): Draft {
  return state.edit?.draft ?? state.tail;
}

export function updateDraft(state: BarState, patch: Partial<Draft>): BarState {
  if (state.edit)
    return { ...state, edit: { ...state.edit, draft: { ...state.edit.draft, ...patch } } };
  return { ...state, tail: { ...state.tail, ...patch } };
}

/** Moves the input to another part. An unaccepted column search is dropped on the way out. */
export function goToPart(state: BarState, part: Part): BarState {
  const draft = activeDraft(state);
  return updateDraft(state, { part, query: draft.column?.title ?? draft.query });
}

/**
 * Settles the column. With an operator still available on it (typed right after it, e.g.
 * `budget>`), that's settled too and the input moves on to the value. Otherwise the input moves
 * to the operator, keeping the current one if still available, else falling back to `:` (always
 * available).
 */
export function acceptColumn(state: BarState, column: Column, operator?: FilterOperator): BarState {
  if (operator && allows(state, column, operator)) {
    return updateDraft(state, { column, query: column.title, operator, part: 'value' });
  }
  const current = activeDraft(state).operator;
  return updateDraft(state, {
    column,
    query: column.title,
    operator: allows(state, column, current) ? current : ':',
    part: 'operator',
  });
}

function toChip(state: BarState, draft: Draft, key: number): Chip | null {
  const value = draft.value.trim();
  if (!draft.column || !value || !allows(state, draft.column, draft.operator)) return null;
  return { key, column: draft.column, operator: draft.operator, value };
}

/** Turns the active draft into a chip (Enter / Tab). No-op while it's incomplete. */
export function commit(state: BarState): BarState {
  if (state.edit) {
    const original = state.chips[state.edit.index];
    const chip = original && toChip(state, state.edit.draft, original.key);
    if (!chip) return state;
    return { ...state, chips: state.chips.with(state.edit.index, chip), edit: null };
  }
  const chip = toChip(state, state.tail, state.nextKey);
  if (!chip) return state;
  return { ...state, chips: [...state.chips, chip], tail: emptyDraft, nextKey: state.nextKey + 1 };
}

/** Escape: an edited chip reverts; the tail is cleared. */
export function cancel(state: BarState): BarState {
  return state.edit ? { ...state, edit: null } : { ...state, tail: emptyDraft };
}

/** Leaves the edited chip: keeps the edit if complete, otherwise restores the original. */
export function closeEdit(state: BarState): BarState {
  if (!state.edit) return state;
  const committed = commit(state);
  return committed === state ? cancel(state) : committed;
}

/** Reopens a chip in place, with the input on `part`. Any other edit is closed first. */
export function editChip(state: BarState, index: number, part: Part): BarState {
  const closed = closeEdit(state);
  const chip = closed.chips[index];
  if (!chip) return closed;
  const { column, operator, value } = chip;
  return {
    ...closed,
    edit: { index, draft: { column, query: column.title, operator, value, part } },
  };
}

export function removeChip(state: BarState, index: number): BarState {
  const chips = state.chips.filter((_, i) => i !== index);
  const { edit } = state;
  if (!edit || edit.index < index) return { ...state, chips };
  if (edit.index === index) return { ...state, chips, edit: null };
  return { ...state, chips, edit: { ...edit, index: edit.index - 1 } };
}

/** Index of the chip right before the active draft, or -1. */
export function chipBeforeDraft(state: BarState): number {
  return (state.edit?.index ?? state.chips.length) - 1;
}

/** The filters to apply: every chip except the one being edited. */
export function appliedFilters(chips: readonly Chip[], editIndex: number | null): Filter[] {
  return chips
    .filter((_, i) => i !== editIndex)
    .map(({ column, operator, value }) => ({ columnId: column.id, operator, value }));
}
