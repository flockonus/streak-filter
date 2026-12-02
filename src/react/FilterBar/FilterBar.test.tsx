import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FilterBar } from './FilterBar.js';

describe('FilterBar', () => {
  it('renders a search landmark and merges the host className', () => {
    render(<FilterBar className="host-class" />);
    const bar = screen.getByRole('search', { name: 'Filter boxes' });
    expect(bar).toBeInTheDocument();
    expect(bar).toHaveClass('host-class');
  });
});
