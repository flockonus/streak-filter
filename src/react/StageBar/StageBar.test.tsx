import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DropdownColumn, Row } from '../../core/index.js';
import { StageBar } from './StageBar.js';

const status: DropdownColumn = {
  id: 'status',
  title: 'Status',
  type: 'dropdown',
  set: {
    name: 'stages',
    options: ['Lead', 'Won', 'Lost'],
    colors: { Lead: '#7c3aed', Won: '#15803d' },
  },
};

const rows = (...values: string[]): Row[] =>
  values.map((value, index) => ({ id: String(index), values: { status: value } }));

const stages = () =>
  within(screen.getByRole('list', { name: 'Status stages' })).getAllByRole('listitem');

describe('StageBar', () => {
  it("shows every stage in the set's order, with its count", () => {
    render(<StageBar column={status} rows={rows('Won', 'Lead', 'Won')} locale="en" />);
    expect(stages().map((stage) => stage.textContent)).toEqual(['Lead1', 'Won2', 'Lost0']);
  });

  it('colours stages from the set, and marks the ones with no rows', () => {
    render(<StageBar column={status} rows={rows('Won')} />);
    const [lead, won, lost] = stages().map((item) => item.firstElementChild as HTMLElement);
    expect(lead).toHaveStyle({ '--_tone': '#7c3aed' });
    expect(lead).toHaveAttribute('data-empty');
    expect(won).not.toHaveAttribute('data-empty');
    expect(lost?.style.getPropertyValue('--_tone')).toBe('');
  });

  it('follows the rows it is given', () => {
    const { rerender } = render(<StageBar column={status} rows={rows('Lost')} locale="en" />);
    rerender(<StageBar column={status} rows={rows('Lost', 'Lost', 'Won')} locale="en" />);
    expect(stages().map((stage) => stage.textContent)).toEqual(['Lead0', 'Won1', 'Lost2']);
  });

  it('shows text, not buttons, without onSelect', () => {
    render(<StageBar column={status} rows={rows('Won')} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks for a stage when it is clicked, empty ones too', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn<(option: string) => void>();
    render(<StageBar column={status} rows={rows('Won')} onSelect={onSelect} locale="en" />);
    await user.click(screen.getByRole('button', { name: 'Won 1' }));
    await user.click(screen.getByRole('button', { name: 'Lost 0' }));
    expect(onSelect.mock.calls).toEqual([['Won'], ['Lost']]);
  });
});
