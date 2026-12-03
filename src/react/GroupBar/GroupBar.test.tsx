import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Column } from '../../core/index.js';
import { GroupBar } from './GroupBar.js';

const columns: Column[] = [
  { id: 'status', title: 'Status', type: 'text' },
  { id: 'start', title: 'Start date', type: 'date' },
  { id: 'budget', title: 'Budget', type: 'number' },
];

/** Controlled, as a host would use it; `onChange` spies on every call. */
function setup(initial: string | null = null) {
  const user = userEvent.setup();
  const onChange = vi.fn<(columnId: string | null) => void>();
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <GroupBar
        columns={columns}
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    );
  }
  render(<Host />);
  return { user, onChange, input: screen.getByRole('combobox', { name: 'Group by column' }) };
}

const options = () => screen.getAllByRole('option').map((option) => option.textContent);

describe('GroupBar', () => {
  it('finds a column as typed, typos forgiven, and accepts it with Enter', async () => {
    const { user, onChange, input } = setup();
    await user.type(input, 'buget');
    expect(options()).toEqual(['Budget']);
    await user.keyboard('{Enter}');

    expect(onChange).toHaveBeenLastCalledWith('budget');
    expect(screen.getByRole('group', { name: 'Grouped by Budget' })).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('browses every column on click or ↓, and accepts with Tab', async () => {
    const { user, onChange, input } = setup();
    await user.click(input);
    expect(options()).toEqual(['Status', 'Start date', 'Budget']);
    await user.keyboard('{Escape}{ArrowDown}{ArrowDown}{Tab}');
    expect(onChange).toHaveBeenLastCalledWith('start');
  });

  it('holds one column: accepting another replaces it', async () => {
    const { user, onChange, input } = setup('status');
    await user.type(input, 'bud{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('budget');
    expect(screen.getAllByRole('group', { name: /^Grouped by/ })).toHaveLength(1);
  });

  it('removes the column with Backspace twice, or with ×', async () => {
    const { user, onChange, input } = setup('status');
    await user.click(input);
    await user.keyboard('{Backspace}');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Grouped by Status' })).toHaveAttribute(
      'data-selected',
    );
    expect(
      screen.getByText('Press Backspace again to stop grouping by Status'),
    ).toBeInTheDocument();
    await user.keyboard('{Backspace}');
    expect(onChange).toHaveBeenLastCalledWith(null);

    await user.type(input, 'sta{Enter}');
    await user.click(screen.getByRole('button', { name: 'Stop grouping by Status' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('Escape closes the list, then clears the input', async () => {
    const { user, input } = setup();
    await user.type(input, 'sta');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveValue('sta');
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('');
  });

  it('keeps its "Group by" label, which focuses the input', async () => {
    const { user, input } = setup();
    await user.click(screen.getByText('Group by'));
    expect(input).toHaveFocus();
  });
});
