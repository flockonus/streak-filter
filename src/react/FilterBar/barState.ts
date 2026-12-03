import {
  conflicts,
  operatorsFor,
  operatorsNamed,
  sanitizeValue,
  takesValue,
  type Column,
  type Filter,
  type FilterOperator,
} from '../../core/index.js';

/**
 * FilterBar state and its transitions — pure functions, no React.
 *
 * The bar holds committed chips plus one *draft* being typed. A draft is a chip-to-be with
 * three parts, edited one at a time by the input: column → operator → value. `$SET` / `$NONE`
 * have no value part.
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
  /** Operator-part text while a word operator is typed (`$n…`); '' otherwise. */
  operatorQuery: string;
  value: string;
  /** The part the input is editing. */
  part: Part;
}

export interface Chip {
  key: number;
  column: Column;
  operator: FilterOperator;
  value: string;
  /**
   * Knocked out by a newer, conflicting filter (see `knockOut`). No longer counts anywhere; it
   * stays only so the UI can animate it away, then calls `dropChip`.
   */
  leaving?: true;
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
  operatorQuery: '',
  value: '',
  part: 'column',
};

/** Whether the column's type takes the operator (`>` / `<` aren't for text). */
function allows(column: Column, operator: FilterOperator): boolean {
  return operatorsFor(column.type).includes(operator);
}

/** What the operator list offers: the column type's operators, narrowed by a typed `$word`. */
export function operatorOptions(state: BarState): FilterOperator[] {
  const draft = activeDraft(state);
  if (draft.part !== 'operator' || !draft.column) return [];
  const operators = operatorsFor(draft.column.type);
  return draft.operatorQuery ? operatorsNamed(draft.operatorQuery, operators) : [...operators];
}

/** Two chips that can't both stand: same column, conflicting operators (core `conflicts`). */
function clash(a: Chip, b: Chip): boolean {
  return a.column.id === b.column.id && conflicts(a.operator, b.operator);
}

/**
 * Filters on unknown columns, with an operator their column's type can't take, or with no value
 * left once sanitised, are dropped. Conflicts resolve as they would when typed: the later
 * filter knocks out the earlier.
 */
export function initialState(columns: readonly Column[], filters: readonly Filter[]): BarState {
  const byId = new Map(columns.map((column) => [column.id, column]));
  let chips: Chip[] = [];
  filters.forEach(({ columnId, operator, value }, key) => {
    const column = byId.get(columnId);
    const chip = column && toChip(withCleanValue({ ...emptyDraft, column, operator, value }), key);
    if (!chip) return;
    chips = [...chips.filter((earlier) => !clash(earlier, chip)), chip];
  });
  return { chips, tail: emptyDraft, edit: null, nextKey: filters.length };
}

/** The draft the user is typing in: the edited chip if any, else the tail. */
export function activeDraft(state: BarState): Draft {
  return state.edit?.draft ?? state.tail;
}

/**
 * Every draft change goes through here, so the value only ever holds what its column type takes
 * (core `sanitizeValue`): typing, and changing a chip's column or operator, drop the rest.
 */
export function updateDraft(state: BarState, patch: Partial<Draft>): BarState {
  const draft = withCleanValue({ ...activeDraft(state), ...patch });
  return state.edit ? { ...state, edit: { ...state.edit, draft } } : { ...state, tail: draft };
}

function withCleanValue(draft: Draft): Draft {
  if (!draft.column) return draft;
  const value = sanitizeValue(draft.column.type, draft.operator, draft.value);
  return value === draft.value ? draft : { ...draft, value };
}

/** Moves the input to another part. Unaccepted searches (column, `$word`) are dropped. */
export function goToPart(state: BarState, part: Part): BarState {
  const draft = activeDraft(state);
  return updateDraft(state, { part, query: draft.column?.title ?? draft.query, operatorQuery: '' });
}

/**
 * Settles the column. With an operator its type takes (typed right after it, e.g. `budget>`),
 * that's settled too and the input moves on to the value. Otherwise the input moves to the
 * operator, keeping the current one if the type takes it, else falling back to `:`.
 */
export function acceptColumn(state: BarState, column: Column, operator?: FilterOperator): BarState {
  const settled = { column, query: column.title, operatorQuery: '' };
  if (operator && allows(column, operator)) {
    return updateDraft(state, { ...settled, operator, part: 'value' });
  }
  const current = activeDraft(state).operator;
  return updateDraft(state, {
    ...settled,
    operator: allows(column, current) ? current : ':',
    part: 'operator',
  });
}

function toChip(draft: Draft, key: number): Chip | null {
  const { column, operator } = draft;
  if (!column || !allows(column, operator)) return null;
  if (!takesValue(operator)) return { key, column, operator, value: '' };
  const value = draft.value.trim();
  return value ? { key, column, operator, value } : null;
}

/**
 * The one rule for conflicts: the chip just placed wins. Older chips it clashes with (a second
 * `>` / `<` / `$SET` / `$NONE`, or anything against `$NONE`) are marked as leaving. Nothing is
 * ever blocked while typing: an old filter the user forgot is likely the stale one.
 */
function knockOut(chips: readonly Chip[], placed: Chip): Chip[] {
  return chips.map((chip) =>
    chip !== placed && !chip.leaving && clash(chip, placed) ? { ...chip, leaving: true } : chip,
  );
}

/** Turns the active draft into a chip (Enter / Tab). No-op while it's incomplete. */
export function commit(state: BarState): BarState {
  if (state.edit) {
    const original = state.chips[state.edit.index];
    const chip = original && toChip(state.edit.draft, original.key);
    if (!chip) return state;
    return {
      ...state,
      chips: knockOut(state.chips.with(state.edit.index, chip), chip),
      edit: null,
    };
  }
  const chip = toChip(state.tail, state.nextKey);
  if (!chip) return state;
  return {
    ...state,
    chips: knockOut([...state.chips, chip], chip),
    tail: emptyDraft,
    nextKey: state.nextKey + 1,
  };
}

/**
 * A finished filter from outside the bar (a table cell's ➕), placed as if typed and committed:
 * after the chips, leaving the draft being typed alone. It knocks out what it conflicts with,
 * and, for `:`, a `!` on the same value (together they'd match nothing). Adding a filter the bar
 * already has (same column, operator and value, any case) changes nothing.
 *
 * With `replace` (a stage picked in `StageBar`), every other filter on its column is knocked out
 * first, so the new one is the column's only filter; one the bar already has stays as it is.
 */
export function addFilter(
  state: BarState,
  column: Column,
  operator: FilterOperator,
  value: string,
  replace = false,
): BarState {
  const draft = { ...emptyDraft, column, query: column.title, operator, value };
  const placed = toChip(draft, state.nextKey);
  if (!placed) return state;
  const onColumn = (chip: Chip) => !chip.leaving && chip.column.id === column.id;
  const same = (chip: Chip, op: FilterOperator) =>
    onColumn(chip) &&
    chip.operator === op &&
    chip.value.toLowerCase() === placed.value.toLowerCase();
  const kept = state.chips.find((chip) => same(chip, operator));
  if (replace) {
    const others = state.chips.filter((chip) => onColumn(chip) && chip !== kept);
    if (kept && others.length === 0) return state;
    const chips = state.chips.map((chip) =>
      others.includes(chip) ? { ...chip, leaving: true as const } : chip,
    );
    if (kept) return { ...state, chips };
    return { ...state, chips: [...chips, placed], nextKey: state.nextKey + 1 };
  }
  if (kept) return state;
  const chips = knockOut([...state.chips, placed], placed).map((chip) =>
    operator === ':' && same(chip, '!') ? { ...chip, leaving: true as const } : chip,
  );
  return { ...state, chips, nextKey: state.nextKey + 1 };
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
  if (!chip || chip.leaving) return closed;
  const { column, operator, value } = chip;
  const draft = { column, query: column.title, operator, operatorQuery: '', value, part };
  return { ...closed, edit: { index, draft } };
}

export function removeChip(state: BarState, index: number): BarState {
  const chips = state.chips.filter((_, i) => i !== index);
  const { edit } = state;
  if (!edit || edit.index < index) return { ...state, chips };
  if (edit.index === index) return { ...state, chips, edit: null };
  return { ...state, chips, edit: { ...edit, index: edit.index - 1 } };
}

/** Removes a leaving chip once its exit animation is over. */
export function dropChip(state: BarState, key: number): BarState {
  const index = state.chips.findIndex((chip) => chip.key === key);
  return index === -1 ? state : removeChip(state, index);
}

/** Index of the live chip right before the active draft, or -1. */
export function chipBeforeDraft(state: BarState): number {
  const end = state.edit?.index ?? state.chips.length;
  return state.chips.findLastIndex((chip, i) => i < end && !chip.leaving);
}

/** The filters to apply: every live chip except the one being edited. */
export function appliedFilters(chips: readonly Chip[], editIndex: number | null): Filter[] {
  return chips
    .filter((chip, i) => i !== editIndex && !chip.leaving)
    .map(({ column, operator, value }) => ({ columnId: column.id, operator, value }));
}
