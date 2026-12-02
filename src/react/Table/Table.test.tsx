import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Column, Row } from '../../core/index.js';
import { Table } from './Table.js';

const columns: Column[] = [
  { id: 'name', title: 'Project name', type: 'text' },
  { id: 'start', title: 'Start date', type: 'date' },
  { id: 'budget', title: '预算 Budget', type: 'currency', currency: 'USD' },
];

const rows: Row[] = [
  {
    id: 'a',
    values: { name: 'Harbor View Tower', start: Date.UTC(2025, 2, 10), budget: 48500000 },
  },
  { id: 'b', values: { name: 'Old Mill Loft', start: null } },
];

describe('Table', () => {
  it('renders one column header per column and one row per box', () => {
    render(<Table columns={columns} rows={rows} />);
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toEqual(['Project name', 'Start date', '预算 Budget']);
    // +1 for the header row
    expect(screen.getAllByRole('row')).toHaveLength(rows.length + 1);
  });

  it('formats cells by column type and leaves missing values empty', () => {
    render(<Table columns={columns} rows={rows} locale="en-US" />);
    const bodyRows = screen.getAllByRole('row').slice(1);
    const cellTexts = bodyRows.map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((td) => td.textContent),
    );

    expect(cellTexts).toEqual([
      ['Harbor View Tower', 'Mar 10, 2025', '$48,500,000.00'],
      ['Old Mill Loft', '', ''],
    ]);
  });
});
