import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createColumnSearch, type Column } from '../../core/index.js';
import { cx } from '../cx.js';
import { Chip } from '../FilterBar/Chip.js';
import { Listbox, optionId } from '../FilterBar/Listbox.js';
import { ColumnOption } from '../FilterBar/Options.js';
import styles from './GroupBar.module.css';

export interface GroupBarProps {
  /** Columns the user can group by; autocomplete searches their titles. */
  columns: readonly Column[];
  /** Id of the column rows are grouped by; `null` for no groups. */
  value: string | null;
  /** Called with the new column id, or `null` when grouping is removed. */
  onChange: (columnId: string | null) => void;
  /** Extra class on the root element — the escape hatch for host styling. */
  className?: string | undefined;
}

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

/**
 * One line for choosing the group-by column; meant to sit right under `FilterBar`. Finding a
 * column works as in the filter bar's column step: type to search (typos forgiven), ↑ ↓ to move
 * (↓ or a click on an empty input browses every column), Enter / Tab to accept, Escape to close
 * then clear. One column at most: the chosen one shows as a chip, and accepting another replaces
 * it. Backspace on an empty input selects the chip, a second Backspace removes it, as × does.
 */
export function GroupBar({ columns, value, onChange, className }: GroupBarProps) {
  const listId = useId();
  const inputId = useId();
  const search = useMemo(() => createColumnSearch(columns), [columns]);
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /** The chip is selected by Backspace; the next Backspace removes it. */
  const [armed, setArmed] = useState(false);

  const grouped = columns.find((column) => column.id === value);
  const matches = useMemo(() => search(query), [search, query]);
  const activeIndex = Math.min(active, matches.length - 1);
  const listVisible = open && matches.length > 0;

  function browse() {
    setOpen(true);
    setActive(0);
  }

  function choose(column: Column) {
    onChange(column.id);
    setQuery('');
    setOpen(false);
    setArmed(false);
  }

  function remove() {
    onChange(null);
    setArmed(false);
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return; // IME (e.g. Japanese) owns Enter
    const { key } = event;
    if (key !== 'Backspace' && !MODIFIER_KEYS.has(key)) setArmed(false);

    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      const step = key === 'ArrowDown' ? 1 : -1;
      if (listVisible) setActive((activeIndex + step + matches.length) % matches.length);
      else browse();
    } else if (key === 'Enter' || key === 'Tab') {
      // Tab only stays here when there is a column to accept.
      const match = matches[activeIndex];
      if (!match || !(listVisible || query)) return;
      event.preventDefault();
      choose(match.column);
    } else if (key === 'Escape') {
      if (listVisible) setOpen(false);
      else setQuery('');
    } else if (key === 'Backspace') {
      const { selectionStart, selectionEnd } = event.currentTarget;
      if (!grouped || selectionStart !== 0 || selectionEnd !== 0) return;
      event.preventDefault();
      if (armed) remove();
      else setArmed(true);
    }
  }

  return (
    <div role="group" aria-label="Group boxes" className={cx(styles.root, className)}>
      <label htmlFor={inputId} className={styles.label}>
        Group by
      </label>
      {grouped && (
        <Chip
          label={`Grouped by ${grouped.title}`}
          removeLabel={`Stop grouping by ${grouped.title}`}
          editing={false}
          selected={armed}
          onRemove={remove}
        >
          {/* Clicking the column shows the list, to pick another. */}
          <button
            type="button"
            tabIndex={-1}
            className={styles.column}
            onMouseDown={(event) => {
              event.preventDefault(); // keep focus where it is; onClick moves it
            }}
            onClick={() => {
              inputRef.current?.focus();
              browse();
            }}
          >
            {grouped.title}
          </button>
        </Chip>
      )}
      <span className={styles.field}>
        <input
          ref={inputRef}
          id={inputId}
          role="combobox"
          aria-label="Group by column"
          aria-autocomplete="list"
          aria-expanded={listVisible}
          aria-controls={listVisible ? listId : undefined}
          aria-activedescendant={listVisible ? optionId(listId, activeIndex) : undefined}
          className={styles.input}
          placeholder={grouped ? '' : 'Choose a column…'}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setArmed(false);
            browse();
          }}
          onKeyDown={onKeyDown}
          onClick={browse}
          onBlur={() => {
            setOpen(false);
            setArmed(false);
          }}
        />
        {listVisible && (
          <Listbox
            id={listId}
            label="Columns"
            items={matches}
            getKey={(match) => match.column.id}
            renderItem={(match) => <ColumnOption match={match} />}
            active={activeIndex}
            onHover={setActive}
            onPick={(match) => {
              choose(match.column);
            }}
          />
        )}
      </span>
      <span className={styles.announce} aria-live="polite">
        {armed && grouped && `Press Backspace again to stop grouping by ${grouped.title}`}
      </span>
    </div>
  );
}
