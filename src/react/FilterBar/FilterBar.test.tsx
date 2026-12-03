import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef } from 'react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Column, Filter } from '../../core/index.js';
import { FilterBar, type AddFilterOptions, type FilterBarHandle } from './FilterBar.js';

const columns: Column[] = [
  { id: 'status', title: 'Status', type: 'text' },
  { id: 'start', title: 'Start date', type: 'date' },
  { id: 'budget', title: 'Budget', type: 'number' },
];

const inProgress: Filter = { columnId: 'status', operator: ':', value: 'In progress' };
const bigBudget: Filter = { columnId: 'budget', operator: '>', value: '1000' };

function setup(defaultFilters: Filter[] = []) {
  const user = userEvent.setup();
  const onChange = vi.fn<(filters: Filter[]) => void>();
  render(
    <>
      <FilterBar columns={columns} defaultFilters={defaultFilters} onChange={onChange} />
      <button type="button">Outside</button>
    </>,
  );
  /** The trailing draft's input (the last one; an edited chip adds another before it). */
  const tail = () => {
    const input = within(screen.getByRole('search')).getAllByRole('combobox').at(-1);
    if (!input) throw new Error('No tail input');
    return input;
  };
  /** The filters most recently reported as applied. */
  const applied = () => onChange.mock.lastCall?.[0];
  return { user, onChange, applied, tail, input: tail() };
}

const chip = (label: string) => screen.getByRole('group', { name: label });
const operatorOptions = () =>
  within(screen.getByRole('listbox', { name: 'Operators' }))
    .getAllByRole('option')
    .map((option) => option.textContent);
const optionTitles = () => screen.getAllByRole('option').map((option) => option.textContent);

/** By text, not accessible name: happy-dom spaces out `<mark>` ("Start dat e"); browsers don't. */
function getOption(title: string): HTMLElement {
  const option = screen.getAllByRole('option').find((element) => element.textContent === title);
  if (!option) throw new Error(`No option "${title}"`);
  return option;
}

describe('FilterBar — busy', () => {
  it('shows a progress spinner while busy, and nothing otherwise', () => {
    const { rerender } = render(<FilterBar columns={columns} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    rerender(<FilterBar columns={columns} busy />);
    expect(screen.getByRole('progressbar', { name: 'Filtering' })).toBeInTheDocument();
  });
});

describe('FilterBar — values per column type', () => {
  it('a number takes an optional -, digits and one period; the rest is dropped as typed', async () => {
    const { user, input, applied } = setup();
    await user.type(input, 'bud{Enter}>-1a,2.5.0x{Enter}');
    expect(applied()).toEqual([{ columnId: 'budget', operator: '>', value: '-12.50' }]);
  });

  it('a letter typed at the operator step of a number column is dropped', async () => {
    const { user, input, tail } = setup();
    await user.type(input, 'bud{Enter}x');
    expect(tail()).toHaveAccessibleName('Operator');
  });

  it('keeps the caret where a dropped character was typed', async () => {
    const { user, input, tail } = setup();
    await user.type(input, 'bud:1000');
    await user.keyboard('{ArrowLeft}{ArrowLeft}x5');
    expect(tail()).toHaveValue('10500');
  });

  it('a date takes parts of yyyy-mm-dd hh:mm:ss, or a month abbreviation', async () => {
    const { user, input, applied } = setup();
    await user.type(input, 'start:2026/03{Enter}start:March{Enter}start>mar2026{Enter}');
    expect(applied()).toEqual([
      { columnId: 'start', operator: ':', value: '202603' },
      { columnId: 'start', operator: ':', value: 'Mar' },
      { columnId: 'start', operator: '>', value: '2026' },
    ]);
  });

  it('sanitises default filters the same way, dropping any left empty', () => {
    render(
      <FilterBar
        columns={columns}
        defaultFilters={[
          { columnId: 'budget', operator: '>', value: '1,000' },
          { columnId: 'budget', operator: '<', value: 'lots' },
        ]}
      />,
    );
    expect(chip('Budget more than 1000')).toBeInTheDocument();
    expect(screen.getAllByRole('group')).toHaveLength(1);
  });
});

describe('FilterBar — column autocomplete', () => {
  it('renders a search landmark and merges the host className', () => {
    render(<FilterBar columns={columns} className="host-class" />);
    expect(screen.getByRole('search', { name: 'Filter boxes' })).toHaveClass('host-class');
  });

  it('suggests matching columns from the first character, best first', async () => {
    const { user, input } = setup();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.type(input, 's');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(optionTitles()).toEqual(['Status', 'Start date']);
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('highlights the matched part of each title', async () => {
    const { user, input } = setup();
    await user.type(input, 'dat');
    expect(within(getOption('Start date')).getByText('dat').tagName).toBe('MARK');
  });

  it('moves the highlight with the arrow keys and accepts with Enter', async () => {
    const { user, input } = setup();
    await user.type(input, 'st{ArrowDown}');
    expect(input).toHaveAttribute('aria-activedescendant', getOption('Start date').id);

    await user.keyboard('{Enter}');
    expect(screen.getByRole('search')).toHaveTextContent('Start date:');
    expect(screen.getByRole('combobox', { name: 'Operator' })).toHaveFocus();
    expect(screen.queryByRole('listbox', { name: 'Columns' })).not.toBeInTheDocument();
  });

  it.each(['{Enter}', '{Tab}'])(
    'accepts the top match with %s, then asks for the operator',
    async (key) => {
      const { user, input } = setup();
      await user.type(input, `bud${key}`);
      expect(screen.getByRole('combobox', { name: 'Operator' })).toHaveFocus();
      expect(screen.getByRole('listbox', { name: 'Operators' })).toBeInTheDocument();
    },
  );

  it.each([':', '>', '<', '~', '!'])('settles column and operator with %s', async (operator) => {
    const { user, input } = setup();
    await user.type(input, `bud${operator}`);
    expect(screen.getByRole('combobox', { name: 'Budget value' })).toHaveFocus();
    expect(screen.getByRole('search')).toHaveTextContent(`Budget${operator}`);
  });

  it('types Space into the query, for multi-word titles', async () => {
    const { user, input } = setup();
    await user.type(input, 'start d');
    expect(input).toHaveValue('start d');
    expect(optionTitles()).toEqual(['Start date']);
  });

  it('lets Tab leave the bar when there is no column to accept', async () => {
    const { user, input } = setup();
    await user.type(input, 'zzz{Tab}');
    // On to the next stop: ⓘ, the bar's last.
    expect(screen.getByRole('button', { name: 'Filter help' })).toHaveFocus();
  });

  it('accepts a column on click', async () => {
    const { user, input } = setup();
    await user.type(input, 'st');
    await user.click(getOption('Start date'));
    expect(screen.getByRole('combobox', { name: 'Operator' })).toHaveFocus();
  });

  it('lists every column when the empty bar is clicked', async () => {
    const { user, input } = setup();
    await user.click(input);
    expect(optionTitles()).toEqual(['Status', 'Start date', 'Budget']);
  });

  it('lists every column with ArrowDown on an empty input (keyboard focus)', async () => {
    const { user } = setup();
    await user.tab();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    expect(optionTitles()).toEqual(['Status', 'Start date', 'Budget']);
  });

  it('closes on Escape, then clears the draft on a second Escape', async () => {
    const { user, input } = setup();
    await user.type(input, 'st{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveValue('st');

    await user.keyboard('{Escape}');
    expect(input).toHaveValue('');
  });
});

describe('FilterBar — operators', () => {
  it('lists every operator for a number column, with : selected', async () => {
    const { user, input } = setup();
    await user.type(input, 'bud{Enter}');
    expect(operatorOptions()).toEqual([
      ':equals',
      '>more than',
      '<less than',
      '~contains',
      '!not equal',
      '$SEThas a value',
      '$NONEis empty',
    ]);
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('offers no > or < for a text column, and ignores them when typed', async () => {
    const { user, input, tail } = setup();
    await user.type(input, 'stat{Enter}');
    expect(operatorOptions()).toEqual([
      ':equals',
      '~contains',
      '!not equal',
      '$SEThas a value',
      '$NONEis empty',
    ]);

    await user.keyboard('>');
    expect(tail()).toHaveAccessibleName('Operator');
    expect(tail()).toHaveValue(':');
  });

  it('picks the highlighted operator with Enter or Tab', async () => {
    const { user, input, applied } = setup();
    await user.type(input, 'bud{Enter}{ArrowDown}{Tab}1000{Enter}');
    expect(applied()).toEqual([bigBudget]);
  });

  it('picks an operator by typing it', async () => {
    const { user, input, applied } = setup();
    await user.type(input, 'bud{Enter}>1000{Enter}');
    expect(chip('Budget more than 1000')).toBeInTheDocument();
    expect(applied()).toEqual([bigBudget]);
  });

  it('picks an operator on click', async () => {
    const { user, input, tail } = setup();
    await user.type(input, 'stat{Enter}');
    const notEqual = screen.getAllByRole('option').find((o) => o.textContent === '!not equal');
    if (!notEqual) throw new Error('No "not equal" option');
    await user.click(notEqual);
    expect(tail()).toHaveAccessibleName('Status value');
    expect(screen.getByRole('search')).toHaveTextContent('Status!');
  });

  it('goes to the operator list when an operator typed after a column does not apply to it', async () => {
    const { user, input, tail } = setup();
    await user.type(input, 'stat>');
    expect(tail()).toHaveAccessibleName('Operator');
    expect(operatorOptions()).toEqual([
      ':equals',
      '~contains',
      '!not equal',
      '$SEThas a value',
      '$NONEis empty',
    ]);
  });

  it("opens on a chip's current operator when it is clicked", async () => {
    const { user, applied } = setup([bigBudget]);
    await user.click(screen.getByRole('button', { name: '>' }));
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowDown}{Enter}{Enter}');
    expect(applied()).toEqual([{ ...bigBudget, operator: '<' }]);
  });
});

describe('FilterBar — chips', () => {
  it('drops default filters whose operator the column cannot take', () => {
    setup([{ columnId: 'status', operator: '>', value: 'x' }, bigBudget]);
    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual([
      'Budget more than 1000',
    ]);
  });

  it('falls back to : when the column changes to one that cannot take the operator', async () => {
    const { user, applied } = setup([bigBudget]);
    await user.click(screen.getByRole('button', { name: 'Budget' }));
    const input = within(chip('Budget more than 1000')).getByRole('combobox', { name: 'Column' });
    await user.clear(input);
    await user.type(input, 'stat{Enter}');
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{Enter}{Enter}');
    expect(applied()).toEqual([{ columnId: 'status', operator: ':', value: '1000' }]);
  });

  it('turns column, operator and value into a chip on Enter, and applies it', async () => {
    const { user, input, applied, tail } = setup();
    await user.type(input, 'bud:5{Enter}');

    expect(chip('Budget equals 5')).toBeInTheDocument();
    expect(applied()).toEqual([{ columnId: 'budget', operator: ':', value: '5' }]);
    expect(tail()).toHaveAccessibleName('Column');
    expect(tail()).toHaveValue('');
    expect(tail()).toHaveFocus();
  });

  it('commits on Tab too; spaces are fine inside a value', async () => {
    const { user, input, applied } = setup();
    await user.type(input, 'stat:In progress{Tab}');
    expect(applied()).toEqual([inProgress]);
  });

  it('takes a value starting with an operator character as plain text', async () => {
    const { user, input, applied } = setup();
    await user.type(input, 'stat:!urgent{Enter}');
    expect(applied()).toEqual([{ ...inProgress, value: '!urgent' }]);
  });

  it('reads accept and operator characters from text, not only keydown (paste, virtual keyboards)', async () => {
    const { user, input, tail } = setup();
    await user.type(input, 'bud');
    await user.paste(':');
    expect(tail()).toHaveAccessibleName('Budget value');

    await user.keyboard('{Backspace}');
    await user.paste('<');
    expect(tail()).toHaveAccessibleName('Budget value');
    expect(screen.getByRole('button', { name: '<' })).toBeInTheDocument();
  });

  it('needs a value before it becomes a chip', async () => {
    const { user, input, onChange } = setup();
    await user.type(input, 'bud:{Enter}');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('backspaces from the value through the operator to the column', async () => {
    const { user, input, tail } = setup();
    await user.type(input, 'bud:{Backspace}');
    expect(tail()).toHaveAccessibleName('Operator');

    await user.keyboard('<');
    expect(tail()).toHaveAccessibleName('Budget value');
    expect(screen.getByRole('button', { name: '<' })).toHaveAttribute('title', 'less than');

    await user.keyboard('{Backspace}{Backspace}');
    expect(tail()).toHaveAccessibleName('Column');
    expect(tail()).toHaveValue('Budget');
  });

  it('edits a chip in place when a part is clicked; unapplied until committed', async () => {
    const { user, applied } = setup([inProgress, bigBudget]);
    await user.click(
      within(chip('Status equals In progress')).getByRole('button', { name: 'In progress' }),
    );

    const editing = chip('Status equals In progress');
    expect(editing).toHaveAttribute('data-editing');
    expect(applied()).toEqual([bigBudget]);

    const input = within(editing).getByRole('combobox', { name: 'Status value' });
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, 'Planning{Enter}');

    expect(chip('Status equals Planning')).not.toHaveAttribute('data-editing');
    expect(applied()).toEqual([{ ...inProgress, value: 'Planning' }, bigBudget]);
  });

  it('keeps operator and value when the column is changed', async () => {
    const { user, applied } = setup([bigBudget]);
    await user.click(screen.getByRole('button', { name: 'Budget' }));
    const input = within(chip('Budget more than 1000')).getByRole('combobox', { name: 'Column' });

    await user.clear(input);
    await user.type(input, 'sta{ArrowDown}{Enter}{Enter}{Enter}'); // column, operator, value
    expect(applied()).toEqual([{ ...bigBudget, columnId: 'start' }]);
  });

  it('drops what the new column type does not take from the value', async () => {
    const { user } = setup([inProgress]);
    await user.click(screen.getByRole('button', { name: 'Status' }));
    const input = within(chip('Status equals In progress')).getByRole('combobox', {
      name: 'Column',
    });

    await user.clear(input);
    await user.type(input, 'bud{Enter}{Enter}'); // column, operator
    expect(screen.getByRole('combobox', { name: 'Budget value' })).toHaveValue('');
  });

  it('reverts an edit on Escape', async () => {
    const { user, applied } = setup([inProgress]);
    await user.click(screen.getByRole('button', { name: 'In progress' }));
    await user.keyboard('zzz{Escape}');

    expect(chip('Status equals In progress')).not.toHaveAttribute('data-editing');
    expect(applied()).toEqual([inProgress]);
  });

  it('keeps an edit when focus leaves the bar', async () => {
    const { user, applied } = setup([inProgress]);
    await user.click(screen.getByRole('button', { name: 'In progress' }));
    await user.keyboard('!');
    await user.click(screen.getByRole('button', { name: 'Outside' }));

    await waitFor(() => {
      expect(applied()).toEqual([{ ...inProgress, value: 'In progress!' }]);
    });
  });

  it('removes a chip with its × button', async () => {
    const { user, applied } = setup([inProgress, bigBudget]);
    await user.click(
      screen.getByRole('button', { name: 'Remove filter Status equals In progress' }),
    );
    expect(
      screen.queryByRole('group', { name: 'Status equals In progress' }),
    ).not.toBeInTheDocument();
    expect(applied()).toEqual([bigBudget]);
  });

  it('selects the chip before the caret on Backspace, and removes it on a second one', async () => {
    const { user, input, onChange, applied } = setup([inProgress, bigBudget]);
    await user.click(input);
    await user.keyboard('{Backspace}');
    expect(chip('Budget more than 1000')).toHaveAttribute('data-selected');
    expect(
      screen.getByText('Press Backspace again to remove Budget more than 1000'),
    ).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    await user.keyboard('{Backspace}');
    expect(applied()).toEqual([inProgress]);
  });

  it('deselects the chip on any other key', async () => {
    const { user, input, onChange } = setup([inProgress]);
    await user.click(input);
    await user.keyboard('{Backspace}{Escape}{Backspace}');
    expect(chip('Status equals In progress')).toHaveAttribute('data-selected');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('moves into the previous chip with ← and back out with →', async () => {
    const { user, input, applied, tail } = setup([inProgress]);
    await user.click(input);
    await user.keyboard('{ArrowLeft}');

    const edit = within(chip('Status equals In progress')).getByRole('combobox');
    expect(edit).toHaveFocus();
    expect(edit).toHaveValue('In progress');
    expect(applied()).toEqual([]);

    await user.keyboard('{ArrowRight}');
    expect(tail()).toHaveFocus();
    expect(applied()).toEqual([inProgress]);
  });
});

describe('FilterBar — operators (cont.)', () => {
  it('starts the value with any other character, under the default :', async () => {
    const { user, input, tail, applied } = setup();
    await user.type(input, 'bud{Enter}{ArrowDown}5');
    expect(tail()).toHaveAccessibleName('Budget value');
    expect(tail()).toHaveValue('5');

    await user.keyboard('00{Enter}');
    expect(applied()).toEqual([{ columnId: 'budget', operator: ':', value: '500' }]);
  });
});

describe('FilterBar — several filters on one column', () => {
  it('allows any number of equals, contains and not equal', async () => {
    const { user, input, applied } = setup();
    await user.type(
      input,
      'stat:Planning{Enter}stat:On hold{Enter}stat~prog{Enter}stat!Done{Enter}',
    );
    expect(applied()).toEqual([
      { columnId: 'status', operator: ':', value: 'Planning' },
      { columnId: 'status', operator: ':', value: 'On hold' },
      { columnId: 'status', operator: '~', value: 'prog' },
      { columnId: 'status', operator: '!', value: 'Done' },
    ]);
  });

  it('a new > knocks out the old one on that column when committed', async () => {
    const { user, input, applied } = setup([bigBudget, inProgress]);
    await user.type(input, 'bud{Enter}');
    expect(operatorOptions()).toContain('>more than'); // never blocked

    await user.keyboard('>5000');
    expect(applied()).toBeUndefined(); // nothing changes until the chip is done
    await user.keyboard('{Enter}');
    expect(applied()).toEqual([inProgress, { ...bigBudget, value: '5000' }]);
    // Falling away, and aria-hidden meanwhile (so it has no accessible name to query by).
    const old = screen
      .getAllByRole('group', { hidden: true })
      .find((g) => g.getAttribute('aria-label') === 'Budget more than 1000');
    expect(old).toHaveAttribute('data-leaving');
  });

  it('keeps one > and one < side by side (a range)', async () => {
    const { user, input, applied } = setup([bigBudget]);
    await user.type(input, 'bud<5000{Enter}');
    expect(applied()).toEqual([bigBudget, { ...bigBudget, operator: '<', value: '5000' }]);
  });

  it('settles a > typed after the column even when the column has one', async () => {
    const { user, input, tail } = setup([bigBudget]);
    await user.type(input, 'bud>');
    expect(tail()).toHaveAccessibleName('Budget value');
  });

  it('resolves conflicting default filters like typed ones: the later wins', () => {
    setup([bigBudget, { ...bigBudget, value: '5' }]);
    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual([
      'Budget more than 5',
    ]);
  });

  it('knocks out the old chip when an edit makes it a duplicate >', async () => {
    const lessThan: Filter = { ...bigBudget, operator: '<', value: '9000' };
    const { user, applied } = setup([bigBudget, lessThan]);
    await user.click(screen.getByRole('button', { name: '<' }));
    await user.keyboard('>');
    await user.keyboard('{Enter}');
    expect(applied()).toEqual([{ ...lessThan, operator: '>' }]);
  });
});

describe('FilterBar — $SET and $NONE', () => {
  const setStatus: Filter = { columnId: 'status', operator: '$SET', value: '' };
  const noStatus: Filter = { columnId: 'status', operator: '$NONE', value: '' };

  it('creates a chip right away, with no value part', async () => {
    const { user, input, applied, tail } = setup();
    await user.type(input, 'stat{Enter}{ArrowUp}{ArrowUp}{Enter}'); // ↑ wraps to the bottom
    expect(applied()).toEqual([setStatus]);

    const created = chip('Status has a value');
    expect(
      within(created)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Status', '$SET', '×']);
    expect(tail()).toHaveAccessibleName('Column');
    expect(tail()).toHaveFocus();
  });

  it('is typed as a $word, aliases included', async () => {
    const { user, input, applied } = setup();
    await user.type(input, 'stat$n');
    expect(operatorOptions()).toEqual(['$NONEis empty']);

    await user.keyboard('{Enter}');
    expect(applied()).toEqual([noStatus]);
  });

  it('accepts $NULL for $NONE, with Space', async () => {
    const { user, input, applied } = setup();
    await user.type(input, 'stat{Enter}$null ');
    expect(applied()).toEqual([noStatus]);
  });

  it('goes back to the plain operators when the $ is deleted', async () => {
    const { user, input, tail } = setup();
    await user.type(input, 'stat{Enter}$');
    expect(operatorOptions()).toEqual(['$SEThas a value', '$NONEis empty']);

    await user.keyboard('{Backspace}');
    expect(tail()).toHaveValue(':');
    expect(operatorOptions()).toHaveLength(5);
  });

  it('$NONE knocks out every other filter on its column; they fall away', async () => {
    const notDone: Filter = { columnId: 'status', operator: '!', value: 'Done' };
    const { user, input, applied } = setup([inProgress, bigBudget, notDone, setStatus]);
    await user.type(input, 'stat$none{Enter}');
    expect(applied()).toEqual([bigBudget, noStatus]);

    const falling = screen
      .getAllByRole('group', { hidden: true })
      .filter((group) => group.hasAttribute('data-leaving'));
    expect(falling).toHaveLength(3);
    for (const group of falling) fireEvent.animationEnd(group);
    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual([
      'Budget more than 1000',
      'Status is empty',
    ]);
  });

  it('a later filter on a $NONE column knocks the $NONE out', async () => {
    const { user, input, applied } = setup([noStatus]);
    await user.type(input, 'stat:Done{Enter}');
    expect(applied()).toEqual([{ ...inProgress, value: 'Done' }]);
  });

  it('a second $SET replaces the first', async () => {
    const { user, input, onChange } = setup([setStatus]);
    await user.type(input, 'stat$s{Enter}');
    expect(onChange).not.toHaveBeenCalled(); // same filters as before
    const groups = screen.getAllByRole('group', { hidden: true });
    expect(groups.map((g) => g.hasAttribute('data-leaving'))).toEqual([true, false]);
  });
});

describe('FilterBar — addFilter (from outside the bar)', () => {
  function setupWithHandle(defaultFilters: Filter[] = []) {
    const handle = createRef<FilterBarHandle>();
    const onChange = vi.fn<(filters: Filter[]) => void>();
    render(
      <FilterBar
        ref={handle}
        columns={columns}
        defaultFilters={defaultFilters}
        onChange={onChange}
      />,
    );
    const add = (filter: Filter, options?: AddFilterOptions) => {
      act(() => {
        handle.current?.addFilter(filter, options);
      });
    };
    return { add, applied: () => onChange.mock.lastCall?.[0] };
  }

  it('adds a chip as if typed, and applies it', () => {
    const { add, applied } = setupWithHandle([bigBudget]);
    add(inProgress);
    expect(chip('Status equals In progress')).toBeInTheDocument();
    expect(applied()).toEqual([bigBudget, inProgress]);
  });

  it('changes nothing for a filter the bar already has, in any case', () => {
    const { add, applied } = setupWithHandle([inProgress]);
    add({ ...inProgress, value: 'in PROGRESS' });
    expect(screen.getAllByRole('group')).toHaveLength(1);
    expect(applied()).toBeUndefined(); // never changed
  });

  it('knocks out what it conflicts with, and a ! on the same value', async () => {
    const { add, applied } = setupWithHandle([
      { columnId: 'status', operator: '$NONE', value: '' },
      { columnId: 'status', operator: '!', value: 'Done' },
    ]);
    add({ columnId: 'status', operator: ':', value: 'Done' });
    await waitFor(() => {
      expect(applied()).toEqual([{ columnId: 'status', operator: ':', value: 'Done' }]);
    });
  });

  it('with replace, knocks out every other filter on its column first', () => {
    const { add, applied } = setupWithHandle([
      inProgress,
      bigBudget,
      { columnId: 'status', operator: '~', value: 'hold' },
    ]);
    add({ ...inProgress, value: 'Done' }, { replace: true });
    expect(applied()).toEqual([bigBudget, { ...inProgress, value: 'Done' }]);
    const groups = screen.getAllByRole('group', { hidden: true });
    expect(groups.map((g) => g.hasAttribute('data-leaving'))).toEqual([true, false, true, false]);
  });

  it('with replace, keeps the filter if the bar has it, and drops the rest', () => {
    const { add, applied } = setupWithHandle([inProgress]);
    add(inProgress, { replace: true });
    expect(applied()).toBeUndefined(); // already the column's only filter

    add({ columnId: 'status', operator: '!', value: 'Done' });
    add(inProgress, { replace: true });
    expect(applied()).toEqual([inProgress]);
  });
});

describe('FilterBar help', () => {
  // Focus going back to ⓘ on close is the browser's job (checked there; happy-dom doesn't).
  it('opens a cheat sheet from ⓘ as a modal, closed by its ✕', async () => {
    const { user } = setup();
    const help = screen.getByRole('button', { name: 'Filter help' });
    await user.click(help);
    const sheet = screen.getByRole('dialog', { name: 'Filters at a glance' });
    expect(sheet).toHaveAttribute('open');
    expect(within(sheet).getByRole('heading', { name: 'Operators' })).toBeInTheDocument();

    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(sheet).not.toHaveAttribute('open');
  });

  it('leaves ⓘ out with help={false}', () => {
    render(<FilterBar columns={columns} help={false} />);
    expect(screen.queryByRole('button', { name: 'Filter help' })).not.toBeInTheDocument();
  });

  it('names the line with a "Filter" label, which focuses the new-filter input', async () => {
    const { user, input } = setup([inProgress]);
    await user.click(screen.getByText('Filter'));
    expect(input).toHaveFocus();
  });
});
