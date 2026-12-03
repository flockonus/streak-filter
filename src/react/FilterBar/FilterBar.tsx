import {
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type Ref,
} from 'react';
import {
  createColumnSearch,
  isFilterOperator,
  takesValue,
  type Column,
  type Filter,
  type FilterOperator,
} from '../../core/index.js';
import { cx } from '../cx.js';
import {
  acceptColumn,
  activeDraft,
  addFilter,
  appliedFilters,
  cancel,
  chipBeforeDraft,
  closeEdit,
  commit,
  dropChip,
  editChip,
  goToPart,
  initialState,
  operatorOptions,
  removeChip,
  updateDraft,
  type BarState,
  type Draft,
} from './barState.js';
import { Chip } from './Chip.js';
import { FilterHelp } from './FilterHelp.js';
import { ChipParts, describe } from './ChipParts.js';
import { Listbox, optionId } from './Listbox.js';
import { ColumnOption, OperatorOption } from './Options.js';
import styles from './FilterBar.module.css';

export interface FilterBarProps {
  /** Columns the user can filter by; autocomplete searches their titles. */
  columns: readonly Column[];
  /** Chips to start with. Filters on unknown columns are dropped. */
  defaultFilters?: readonly Filter[] | undefined;
  /** Called with the filters to apply whenever they change. A chip being edited is left out. */
  onChange?: ((filters: Filter[]) => void) | undefined;
  /** Shows a spinner at the end of the bar while results load (`useFilteredRows().filtering`). */
  busy?: boolean | undefined;
  /** Shows ⓘ at the end of the bar, opening a cheat sheet of the filter syntax. Default: true. */
  help?: boolean | undefined;
  /** Extra class on the root element — the escape hatch for host styling. */
  className?: string | undefined;
  /** For adding filters from elsewhere, e.g. `Table`'s `onAddFilter`. */
  ref?: Ref<FilterBarHandle> | undefined;
}

export interface FilterBarHandle {
  /**
   * Adds a finished chip, as if typed: it knocks out filters it conflicts with (and, for `:`, a
   * `!` on the same value), then `onChange` reports the new filters. A filter the bar already
   * has, or one on an unknown column, changes nothing.
   *
   * `replace`: knock out every other filter on the filter's column first, so it's the column's
   * only one (`StageBar` picks a stage this way). If the bar has it already, it stays.
   */
  addFilter: (filter: Filter, options?: AddFilterOptions) => void;
}

export interface AddFilterOptions {
  /** Knock out every other filter on the same column. Default: false. */
  replace?: boolean | undefined;
}

type Target = 'tail' | 'edit';
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);
type Caret = number | 'end';

/**
 * Chips, then the new filter being typed. One input edits one part of a draft at a time (see
 * barState.ts); ← → and Backspace cross part and chip boundaries as if the bar were text.
 */
export function FilterBar({
  columns,
  defaultFilters = [],
  onChange,
  busy = false,
  help = true,
  className,
  ref,
}: FilterBarProps) {
  const listId = useId();
  const tailId = useId();
  const search = useMemo(() => createColumnSearch(columns), [columns]);

  const [state, setState] = useState(() => initialState(columns, defaultFilters));
  useImperativeHandle(
    ref,
    () => ({
      addFilter({ columnId, operator, value }, { replace = false } = {}) {
        const column = columns.find((each) => each.id === columnId);
        if (column) setState((current) => addFilter(current, column, operator, value, replace));
      },
    }),
    [columns],
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /** A chip selected by Backspace; the next Backspace removes it (key, not index: stable). */
  const [armedKey, setArmedKey] = useState<number | null>(null);

  const draft = activeDraft(state);
  const target: Target = state.edit ? 'edit' : 'tail';

  // The popup offers columns in the column part, operators in the operator part.
  const matches = useMemo(
    () => (draft.part === 'column' ? search(draft.query) : []),
    [draft.part, draft.query, search],
  );
  const operators = operatorOptions(state);
  const optionCount = draft.part === 'column' ? matches.length : operators.length;
  const activeIndex = Math.min(active, optionCount - 1);
  const listVisible = open && optionCount > 0;

  // ── Applied filters → host ────────────────────────────────────────────────
  const editIndex = state.edit?.index ?? null;
  const applied = useMemo(() => appliedFilters(state.chips, editIndex), [state.chips, editIndex]);
  const appliedKey = JSON.stringify(applied);
  const lastAppliedKey = useRef(appliedKey);
  const emitChange = useEffectEvent((filters: Filter[]) => onChange?.(filters));
  useEffect(() => {
    if (appliedKey === lastAppliedKey.current) return;
    lastAppliedKey.current = appliedKey;
    emitChange(applied);
  }, [applied, appliedKey]);

  // ── Focus & caret ─────────────────────────────────────────────────────────
  // Transitions can move the input (into a chip, onto another part), so the caret is placed
  // after the render that puts it there.
  const rootRef = useRef<HTMLDivElement>(null);
  const tailInput = useRef<HTMLInputElement>(null);
  const editInput = useRef<HTMLInputElement>(null);
  const pendingCaret = useRef<{ target: Target; at: Caret } | null>(null);

  useLayoutEffect(() => {
    const request = pendingCaret.current;
    const input = (request?.target === 'edit' ? editInput : tailInput).current;
    if (!request || !input) return;
    pendingCaret.current = null;
    const at = request.at === 'end' ? input.value.length : Math.min(request.at, input.value.length);
    input.focus();
    input.setSelectionRange(at, at);
  });

  /**
   * Moves to `next` and puts the caret in its active draft. Landing on an operator always
   * shows the operator list, with the current operator (`:` by default) highlighted.
   */
  function apply(next: BarState, at: Caret = 'end') {
    if (next === state) return;
    const landed = activeDraft(next);
    setState(next);
    setArmedKey(null);
    setOpen(landed.part === 'operator');
    setActive(operatorIndex(next));
    pendingCaret.current = { target: next.edit ? 'edit' : 'tail', at };
  }

  // ── Keyboard ──────────────────────────────────────────────────────────────
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return; // IME (e.g. Japanese) owns Enter/Space
    const { selectionStart, selectionEnd, value } = event.currentTarget;
    const atStart = selectionStart === 0 && selectionEnd === 0;
    const atEnd = selectionStart === value.length && selectionEnd === value.length;
    // Any key but Backspace (or a bare modifier) deselects a chip selected for removal.
    if (event.key !== 'Backspace' && !MODIFIER_KEYS.has(event.key)) setArmedKey(null);

    if (event.key === 'Escape') {
      if (listVisible) setOpen(false);
      else apply(cancel(state));
    } else if (event.key === 'ArrowLeft' && atStart) {
      event.preventDefault();
      stepLeft();
    } else if (event.key === 'ArrowRight' && atEnd) {
      event.preventDefault();
      stepRight();
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && draft.part !== 'value') {
      event.preventDefault();
      moveHighlight(event.key === 'ArrowDown' ? 1 : -1);
    } else if (draft.part === 'column') {
      onColumnKey(event, atStart);
    } else if (draft.part === 'operator') {
      onOperatorKey(event);
    } else {
      onValueKey(event, atStart);
    }
  }

  /** ← at the start of a part: previous part, or into the previous chip. */
  function stepLeft() {
    if (draft.part === 'value') {
      apply(goToPart(state, 'operator'));
    } else if (draft.part === 'operator') {
      apply(goToPart(state, 'column'));
    } else {
      const previous = chipBeforeDraft(state);
      if (previous >= 0) apply(editChip(state, previous, 'value'));
    }
  }

  /** → at the end of a part: next part, or out of an edited chip into the next one. */
  function stepRight() {
    if (draft.part === 'column') {
      if (draft.column) apply(goToPart(state, 'operator'), 0);
    } else if (draft.part === 'operator' && takesValue(draft.operator)) {
      apply(goToPart(state, 'value'), 0);
    } else if (state.edit) {
      // End of the chip (after its value, or its operator for `$SET` / `$NONE`): into the next.
      const closed = closeEdit(state);
      const next = state.edit.index + 1;
      apply(next < closed.chips.length ? editChip(closed, next, 'column') : closed, 0);
    }
  }

  /** ↑ ↓ in the popup; opens it first if closed (an empty column query browses all columns). */
  function moveHighlight(step: number) {
    if (!listVisible) {
      setOpen(true);
      setActive(operatorIndex(state));
    } else {
      setActive((activeIndex + step + optionCount) % optionCount);
    }
  }

  function onColumnKey(event: KeyboardEvent<HTMLInputElement>, atStart: boolean) {
    if (event.key === 'Enter' || event.key === 'Tab') {
      // Tab only stays in the bar when there is a column to accept.
      if (acceptHighlightedColumn()) event.preventDefault();
    } else if (event.key === 'Backspace' && atStart) {
      // Backspacing into the chip before the draft selects it; a second Backspace removes it.
      const previous = chipBeforeDraft(state);
      const chip = state.chips[previous];
      if (!chip) return;
      event.preventDefault();
      if (armedKey === chip.key) apply(removeChip(state, previous), 0);
      else setArmedKey(chip.key);
    }
  }

  function onOperatorKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      acceptHighlightedOperator();
    } else if (event.key === 'Backspace' && !draft.operatorQuery) {
      // (While a `$word` is being typed, Backspace edits it.)
      event.preventDefault();
      apply(goToPart(state, 'column'));
    }
  }

  function onValueKey(event: KeyboardEvent<HTMLInputElement>, atStart: boolean) {
    const { key } = event;
    if (key === 'Enter' || key === 'Tab') {
      const next = commit(state);
      if (next !== state || key === 'Enter') event.preventDefault();
      apply(next);
    } else if (key === 'Backspace' && atStart) {
      event.preventDefault();
      apply(goToPart(state, 'operator'));
    }
  }

  /**
   * Accepts the highlighted (or untouched) column; returns whether there was one. Given an
   * operator the column allows, that's settled too and the value is next; otherwise the
   * operator list is.
   */
  function acceptHighlightedColumn(operator?: FilterOperator, operatorQuery = ''): boolean {
    // An untouched column part keeps its column; otherwise take the highlighted match.
    const untouched = !listVisible && draft.column?.title === draft.query;
    const column = untouched ? draft.column : matches[activeIndex]?.column;
    if (!column || !(listVisible || draft.query)) return false;
    apply(updateDraft(acceptColumn(state, column, operator), { operatorQuery }));
    return true;
  }

  /** On to the value; `$SET` / `$NONE` have none, so their chip is done right away. */
  function acceptOperator(operator: FilterOperator) {
    const next = updateDraft(state, { operator, operatorQuery: '' });
    if (takesValue(operator)) apply(goToPart(next, 'value'), 0);
    else apply(commit(updateDraft(next, { value: '' })));
  }

  function acceptHighlightedOperator() {
    const highlighted = listVisible ? operators[activeIndex] : undefined;
    // A half-typed `$word` with nothing highlighted isn't an operator yet.
    const operator = highlighted ?? (draft.operatorQuery ? undefined : draft.operator);
    if (operator) acceptOperator(operator);
  }

  /**
   * Printable characters are handled here, from the text, not in keydown: paste, IMEs and
   * virtual keyboards insert text without a usable `key`.
   */
  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    const text = event.target.value;
    // Mid-composition (IME), text is provisional: store it, interpret nothing.
    const composing = event.nativeEvent instanceof InputEvent && event.nativeEvent.isComposing;
    const typed = composing ? null : insertedChar(currentText(draft), text);
    setArmedKey(null);

    if (draft.part === 'column') {
      // An operator typed after a column name settles both (`budget>`); `$` settles the column
      // and starts a word operator (`status$n`). Neither becomes part of the query. Space is
      // plain text here: titles have spaces ("Start date").
      if (typed && isFilterOperator(typed)) {
        acceptHighlightedColumn(typed);
        return;
      }
      if (typed === '$') {
        acceptHighlightedColumn(undefined, '$');
        return;
      }
      setState(updateDraft(state, { query: text }));
      setOpen(true);
      setActive(0);
    } else if (draft.part === 'operator') {
      if (draft.operatorQuery || typed === '$') {
        // A word operator being typed: `$`, `$n`, `$null`… narrows the list; Space takes it.
        if (typed === ' ') {
          acceptHighlightedOperator();
          return;
        }
        const operatorQuery = draft.operatorQuery ? text : '$';
        setState(
          updateDraft(state, { operatorQuery: operatorQuery.startsWith('$') ? operatorQuery : '' }),
        );
        setOpen(true);
        setActive(0);
        return;
      }
      // Only operators this column allows can be typed here; Space takes the highlighted one.
      if (typed && isFilterOperator(typed) && operators.includes(typed)) {
        acceptOperator(typed);
      } else if (typed === ' ') {
        acceptHighlightedOperator();
      } else if (typed && !isFilterOperator(typed)) {
        // Anything else starts the value, under the default operator: `status` `d` → `Status: d`.
        // Unless the column's type doesn't take it (a letter on a number): then it's dropped.
        const next = updateDraft(state, { operator: ':', value: typed + draft.value });
        const added = activeDraft(next).value.length - draft.value.length;
        if (added > 0) apply(goToPart(next, 'value'), added);
      }
    } else {
      // The value keeps only what its column type takes (see `updateDraft`). Dropped characters
      // vanish where they were typed, and the caret stays where it was.
      const next = updateDraft(state, { value: text });
      const kept = activeDraft(next).value;
      if (kept !== text) {
        const input = event.target;
        const dropped = text.length - kept.length;
        const caret = Math.max(0, (input.selectionStart ?? text.length) - dropped);
        input.value = kept;
        input.setSelectionRange(caret, caret);
      }
      setState(next);
    }
  }

  /** A chip knocked out by `$NONE` has finished falling away. */
  function onChipLeft(key: number) {
    setState((current) => dropChip(current, key));
  }

  function onInputBlur(event: FocusEvent<HTMLInputElement>) {
    setOpen(false);
    setArmedKey(null);
    // When focus leaves the bar (not just moves between its inputs), settle any chip edit.
    // Deferred: a transition may be remounting the input, and refocuses it right after.
    const root = rootRef.current;
    if (!root || (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)))
      return;
    setTimeout(() => {
      if (!root.contains(document.activeElement)) setState(closeEdit);
    }, 0);
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  /** Attributes shared by the tail and edit inputs; `which` says which draft it edits. */
  function inputProps(d: Draft, which: Target): InputHTMLAttributes<HTMLInputElement> {
    const showList = which === target && listVisible;
    const text = currentText(d);
    return {
      role: 'combobox',
      'aria-label': inputLabel(d),
      'aria-autocomplete': 'list',
      'aria-expanded': showList,
      'aria-controls': showList ? listId : undefined,
      'aria-activedescendant': showList ? optionId(listId, activeIndex) : undefined,
      className: styles.input,
      placeholder: placeholder(d, which, state.chips.length),
      size: which === 'edit' ? Math.max(text.length, 1) : undefined,
      autoComplete: 'off',
      spellCheck: false,
      value: text,
    };
  }

  const suggestions =
    listVisible &&
    (draft.part === 'column' ? (
      <Listbox
        id={listId}
        label="Columns"
        items={matches}
        getKey={(match) => match.column.id}
        renderItem={(match) => <ColumnOption match={match} />}
        active={activeIndex}
        onHover={setActive}
        onPick={(match) => {
          apply(acceptColumn(state, match.column));
        }}
      />
    ) : (
      <Listbox
        id={listId}
        label="Operators"
        items={operators}
        getKey={(operator) => operator}
        renderItem={(operator) => <OperatorOption operator={operator} />}
        active={activeIndex}
        onHover={setActive}
        onPick={acceptOperator}
      />
    ));

  const armedChip = state.chips.find((chip) => chip.key === armedKey);

  return (
    <div
      ref={rootRef}
      role="search"
      aria-label="Filter boxes"
      className={cx(styles.root, className)}
    >
      {/* Names the line once chips have replaced the placeholder; a click starts a new filter. */}
      <label htmlFor={tailId} className={styles.label}>
        Filter
      </label>
      {state.chips.map((chip, index) => {
        const edited = state.edit?.index === index ? state.edit.draft : null;
        return (
          <Chip
            key={chip.key}
            label={describe(edited ?? chip)}
            editing={edited !== null}
            selected={chip.key === armedKey}
            leaving={chip.leaving ?? false}
            onLeft={() => {
              onChipLeft(chip.key);
            }}
            onRemove={() => {
              apply(removeChip(state, index));
            }}
          >
            {edited ? (
              <ChipParts
                parts={edited}
                active={edited.part}
                input={
                  <>
                    <input
                      ref={editInput}
                      {...inputProps(edited, 'edit')}
                      onChange={onInputChange}
                      onKeyDown={onKeyDown}
                      onBlur={onInputBlur}
                    />
                    {target === 'edit' && suggestions}
                  </>
                }
                onEdit={(part, caret) => {
                  apply(goToPart(state, part), caret);
                }}
              />
            ) : (
              <ChipParts
                parts={chip}
                active={null}
                onEdit={(part, caret) => {
                  apply(editChip(state, index, part), caret);
                }}
              />
            )}
          </Chip>
        );
      })}
      <span className={styles.tail}>
        <ChipParts
          parts={state.tail}
          active={state.tail.part}
          grow
          input={
            <>
              <input
                ref={tailInput}
                id={tailId}
                {...inputProps(state.tail, 'tail')}
                onChange={onInputChange}
                onKeyDown={onKeyDown}
                onBlur={onInputBlur}
                onFocus={() => {
                  // Clicking into the tail leaves the chip being edited.
                  if (state.edit) setState(closeEdit(state));
                }}
                onClick={() => {
                  // A click on the column part shows the columns (all of them when empty).
                  if (state.tail.part !== 'column') return;
                  setOpen(true);
                  setActive(0);
                }}
              />
              {target === 'tail' && suggestions}
            </>
          }
          onEdit={(part, caret) => {
            apply(goToPart(closeEdit(state), part), caret);
          }}
        />
      </span>
      {busy && <span role="progressbar" aria-label="Filtering" className={styles.spinner} />}
      {help && <FilterHelp />}
      <span className={styles.announce} aria-live="polite">
        {armedChip && `Press Backspace again to remove ${describe(armedChip)}`}
      </span>
    </div>
  );
}

/** Where the operator list starts: on the active draft's operator (0 outside that part). */
function operatorIndex(state: BarState): number {
  return Math.max(0, operatorOptions(state).indexOf(activeDraft(state).operator));
}

/** What the input shows for the draft's active part. */
function currentText(draft: Draft): string {
  if (draft.part === 'column') return draft.query;
  return draft.part === 'operator' ? draft.operatorQuery || draft.operator : draft.value;
}

/** The single character typed (or pasted) into `before` to give `after`, if that's what happened. */
function insertedChar(before: string, after: string): string | null {
  if (after.length !== before.length + 1) return null;
  let i = 0;
  while (i < before.length && before.charAt(i) === after.charAt(i)) i++;
  return after.slice(0, i) + after.slice(i + 1) === before ? after.charAt(i) : null;
}

function inputLabel(draft: Draft): string {
  if (draft.part === 'column') return 'Column';
  if (draft.part === 'operator') return 'Operator';
  return `${draft.column?.title ?? ''} value`;
}

function placeholder(draft: Draft, which: Target, chipCount: number): string {
  if (draft.part === 'value') return 'value';
  if (draft.part === 'operator' || which === 'edit') return '';
  return chipCount ? 'Add filter…' : 'Choose a column…';
}
