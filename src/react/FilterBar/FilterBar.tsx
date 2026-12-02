import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react';
import {
  createColumnSearch,
  isFilterOperator,
  type Column,
  type Filter,
} from '../../core/index.js';
import { cx } from '../cx.js';
import {
  acceptColumn,
  activeDraft,
  appliedFilters,
  cancel,
  chipBeforeDraft,
  closeEdit,
  commit,
  editChip,
  goToPart,
  initialState,
  removeChip,
  updateDraft,
  type BarState,
  type Draft,
} from './barState.js';
import { Chip } from './Chip.js';
import { ChipParts, describe } from './ChipParts.js';
import { ColumnSuggestions, optionId } from './ColumnSuggestions.js';
import styles from './FilterBar.module.css';

export interface FilterBarProps {
  /** Columns the user can filter by; autocomplete searches their titles. */
  columns: readonly Column[];
  /** Chips to start with. Filters on unknown columns are dropped. */
  defaultFilters?: readonly Filter[] | undefined;
  /** Called with the filters to apply whenever they change. A chip being edited is left out. */
  onChange?: ((filters: Filter[]) => void) | undefined;
  /** Extra class on the root element — the escape hatch for host styling. */
  className?: string | undefined;
}

type Target = 'tail' | 'edit';
type Caret = number | 'end';

/**
 * Chips, then the new filter being typed. One input edits one part of a draft at a time (see
 * barState.ts); ← → and Backspace cross part and chip boundaries as if the bar were text.
 */
export function FilterBar({ columns, defaultFilters = [], onChange, className }: FilterBarProps) {
  const listId = useId();
  const search = useMemo(() => createColumnSearch(columns), [columns]);

  const [state, setState] = useState(() => initialState(columns, defaultFilters));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const draft = activeDraft(state);
  const target: Target = state.edit ? 'edit' : 'tail';

  const matches = useMemo(
    () => (draft.part === 'column' ? search(draft.query) : []),
    [draft.part, draft.query, search],
  );
  const activeIndex = Math.min(active, matches.length - 1);
  const listVisible = open && matches.length > 0;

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

  /** Moves to `next` and puts the caret in its active draft. */
  function apply(next: BarState, at: Caret = 'end') {
    if (next === state) return;
    setState(next);
    setOpen(false);
    setActive(0);
    pendingCaret.current = { target: next.edit ? 'edit' : 'tail', at };
  }

  // ── Keyboard ──────────────────────────────────────────────────────────────
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return; // IME (e.g. Japanese) owns Enter/Space
    const { selectionStart, selectionEnd, value } = event.currentTarget;
    const atStart = selectionStart === 0 && selectionEnd === 0;
    const atEnd = selectionStart === value.length && selectionEnd === value.length;

    if (event.key === 'Escape') {
      if (listVisible) setOpen(false);
      else apply(cancel(state));
    } else if (event.key === 'ArrowLeft' && atStart) {
      event.preventDefault();
      stepLeft();
    } else if (event.key === 'ArrowRight' && atEnd) {
      event.preventDefault();
      stepRight();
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
    } else if (draft.part === 'operator') {
      apply(goToPart(state, 'value'), 0);
    } else if (state.edit) {
      const closed = closeEdit(state);
      const next = state.edit.index + 1;
      apply(next < closed.chips.length ? editChip(closed, next, 'column') : closed, 0);
    }
  }

  function onColumnKey(event: KeyboardEvent<HTMLInputElement>, atStart: boolean) {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      event.preventDefault();
      if (!listVisible) {
        setOpen(true); // with no text, browses every column
        setActive(0);
      } else {
        setActive((activeIndex + step + matches.length) % matches.length);
      }
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      // Tab only stays in the bar when there is a column to accept.
      if (acceptHighlighted(false)) event.preventDefault();
    } else if (event.key === 'Backspace' && atStart) {
      // Backspacing into the chip before the draft removes it.
      const previous = chipBeforeDraft(state);
      if (previous < 0) return;
      event.preventDefault();
      apply(removeChip(state, previous), 0);
    }
  }

  function onOperatorKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      apply(goToPart(state, 'value'), 0);
    } else if (event.key === 'Backspace') {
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

  /** Accepts the highlighted (or untouched) column. Returns whether there was one. */
  function acceptHighlighted(equality: boolean): boolean {
    // An untouched column part keeps its column; otherwise take the highlighted match.
    const untouched = !listVisible && draft.column?.title === draft.query;
    const column = untouched ? draft.column : matches[activeIndex]?.column;
    if (!column || !(listVisible || draft.query)) return false;
    apply(acceptColumn(state, column, equality ? ':' : undefined));
    return true;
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

    if (draft.part === 'column') {
      // `:` accepts a column (with equality) and never becomes part of the query. Space is
      // plain text here: titles have spaces ("Start date").
      if (typed === ':') {
        acceptHighlighted(true);
        return;
      }
      setState(updateDraft(state, { query: text }));
      setOpen(true);
      setActive(0);
    } else if (draft.part === 'operator') {
      // Only operators can be typed here; Space moves on to the value.
      if (typed && isFilterOperator(typed)) {
        apply(goToPart(updateDraft(state, { operator: typed }), 'value'), 0);
      } else if (typed === ' ') {
        apply(goToPart(state, 'value'), 0);
      }
    } else if (typed && isFilterOperator(typed) && draft.value === '') {
      // Shortcut: an operator typed first replaces the current one (`Budget:` → `Budget >`).
      setState(updateDraft(state, { operator: typed }));
    } else {
      setState(updateDraft(state, { value: text }));
    }
  }

  function onInputBlur(event: FocusEvent<HTMLInputElement>) {
    setOpen(false);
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

  const suggestions = listVisible && (
    <ColumnSuggestions
      id={listId}
      matches={matches}
      active={activeIndex}
      onHover={setActive}
      onPick={(match) => {
        apply(acceptColumn(state, match.column));
      }}
    />
  );

  return (
    <div
      ref={rootRef}
      role="search"
      aria-label="Filter boxes"
      className={cx(styles.root, className)}
    >
      {state.chips.map((chip, index) => {
        const edited = state.edit?.index === index ? state.edit.draft : null;
        return (
          <Chip
            key={chip.key}
            label={describe(edited ?? chip)}
            editing={edited !== null}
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
                {...inputProps(state.tail, 'tail')}
                onChange={onInputChange}
                onKeyDown={onKeyDown}
                onBlur={onInputBlur}
                onFocus={() => {
                  // Clicking into the tail leaves the chip being edited.
                  if (state.edit) setState(closeEdit(state));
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
    </div>
  );
}

/** What the input shows for the draft's active part. */
function currentText(draft: Draft): string {
  if (draft.part === 'column') return draft.query;
  return draft.part === 'operator' ? draft.operator : draft.value;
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
  return chipCount ? 'Add filter…' : 'Filter by column…';
}
