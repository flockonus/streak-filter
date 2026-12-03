import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Column, Filter, Row, Sort } from '../../core/index.js';
import { Table } from './Table.js';

const columns: Column[] = [
  { id: 'name', title: 'Project name', type: 'text' },
  { id: 'start', title: 'Start date', type: 'date' },
  { id: 'budget', title: '预算 Budget', type: 'number' },
];

const rows: Row[] = [
  {
    id: 'a',
    values: { name: 'Harbor View Tower', start: Date.UTC(2025, 2, 10), budget: 48500000 },
  },
  { id: 'b', values: { name: 'Old Mill Loft', start: null } },
];

describe('Table', () => {
  it('renders one column header per column, with its type, and one row per box', () => {
    render(<Table columns={columns} rows={rows} />);
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toEqual(['Project name text', 'Start date date', '预算 Budget number']);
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
      ['Harbor View Tower', 'Mar 10, 2025', '48,500,000'],
      ['Old Mill Loft', '', ''],
    ]);
  });

  it('has plain headers without onSortChange', () => {
    render(<Table columns={columns} rows={rows} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('asks for the next sort when a header is clicked', async () => {
    const onSortChange = vi.fn<(sort: Sort | null) => void>();
    const sort: Sort = { columnId: 'budget', direction: 'asc' };
    render(<Table columns={columns} rows={rows} sort={sort} onSortChange={onSortChange} />);

    await userEvent.click(screen.getByRole('button', { name: /Budget/ }));
    expect(onSortChange).toHaveBeenLastCalledWith({ columnId: 'budget', direction: 'desc' });
    await userEvent.click(screen.getByRole('button', { name: /Project name/ }));
    expect(onSortChange).toHaveBeenLastCalledWith({ columnId: 'name', direction: 'asc' });
  });

  it('marks the sorted column with aria-sort', () => {
    const { rerender } = render(
      <Table columns={columns} rows={rows} sort={{ columnId: 'start', direction: 'asc' }} />,
    );
    const ariaSort = () =>
      screen.getAllByRole('columnheader').map((th) => th.getAttribute('aria-sort'));
    expect(ariaSort()).toEqual([null, 'ascending', null]);
    rerender(<Table columns={columns} rows={rows} sort={null} />);
    expect(ariaSort()).toEqual([null, null, null]);
  });

  it('groups runs of equal values under a sub-header with the value and a count', () => {
    const grouped: Row[] = [
      { id: 'x', values: { name: 'A', budget: 5 } },
      { id: 'y', values: { name: 'B', budget: 5 } },
      { id: 'z', values: { name: 'C', budget: null } },
    ];
    render(<Table columns={columns} rows={grouped} groupBy="budget" locale="en-US" />);
    const headers = screen.getAllByRole('rowheader').map((th) => th.textContent);
    expect(headers).toEqual(['52', '((NONE))1']); // value, then count
    const groups = screen.getAllByRole('rowgroup').slice(1); // after <thead>
    expect(groups.map((group) => within(group).getAllByRole('row').length)).toEqual([3, 2]);
  });

  describe('with pageSize', () => {
    const many: Row[] = Array.from({ length: 5 }, (_, index) => ({
      id: `r${index}`,
      values: { name: `Row ${index}`, budget: index < 3 ? 1 : 2 },
    }));
    const names = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).queryAllByRole('cell')[0]?.textContent)
        .filter(Boolean);

    it('draws only the rows of the page, the last page possibly short', () => {
      const { rerender } = render(<Table columns={columns} rows={many} pageSize={2} page={1} />);
      expect(names()).toEqual(['Row 2', 'Row 3']);
      rerender(<Table columns={columns} rows={many} pageSize={2} page={2} />);
      expect(names()).toEqual(['Row 4']);
      rerender(<Table columns={columns} rows={many} pageSize={2} page={9} />); // clamped
      expect(names()).toEqual(['Row 4']);
    });

    it('counts whole groups and repeats a header cut by the page break as continued', () => {
      render(
        <Table columns={columns} rows={many} groupBy="budget" pageSize={2} page={1} locale="en" />,
      );
      const headers = screen.getAllByRole('rowheader').map((th) => th.textContent);
      expect(headers).toEqual(['13 · continued', '22']);
      expect(names()).toEqual(['Row 2', 'Row 3']);
    });
  });

  describe('collapsible groups', () => {
    const many: Row[] = Array.from({ length: 5 }, (_, index) => ({
      id: `r${index}`,
      values: { name: `Row ${index}`, budget: index < 3 ? 1 : 2 },
    }));
    const names = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).queryAllByRole('cell')[0]?.textContent)
        .filter(Boolean);

    it('makes headers toggles that ask to collapse and expand their group', async () => {
      const onChange = vi.fn<(ids: readonly string[]) => void>();
      const { rerender } = render(
        <Table columns={columns} rows={many} groupBy="budget" onCollapsedGroupsChange={onChange} />,
      );
      const first = screen.getByRole('button', { name: /^1/ });
      expect(first).toHaveAttribute('aria-expanded', 'true');
      await userEvent.click(first);
      expect(onChange).toHaveBeenLastCalledWith(['number:1']);

      rerender(
        <Table
          columns={columns}
          rows={many}
          groupBy="budget"
          collapsedGroups={['number:1']}
          onCollapsedGroupsChange={onChange}
        />,
      );
      expect(screen.getByRole('button', { name: /^1/ })).toHaveAttribute('aria-expanded', 'false');
      expect(names()).toEqual(['Row 3', 'Row 4']); // the collapsed group shows its header only
      await userEvent.click(screen.getByRole('button', { name: /^1/ }));
      expect(onChange).toHaveBeenLastCalledWith([]);
    });

    it('counts pages in shown rows, and follows a continued header back to its first page', async () => {
      const onPageChange = vi.fn<(page: number) => void>();
      render(
        <Table
          columns={columns}
          rows={many}
          groupBy="budget"
          pageSize={2}
          page={1}
          onPageChange={onPageChange}
          onCollapsedGroupsChange={vi.fn()}
        />,
      );
      expect(names()).toEqual(['Row 2', 'Row 3']);
      await userEvent.click(screen.getByRole('button', { name: /continued/ }));
      expect(onPageChange).toHaveBeenLastCalledWith(0);
    });
  });

  describe('open cells', () => {
    const cell = (text: string) => screen.getByRole('cell', { name: text });

    it('opens a clicked cell as a read-only field with the whole value', async () => {
      render(<Table columns={columns} rows={rows} locale="en-US" />);
      await userEvent.click(cell('Harbor View Tower'));
      const field = screen.getByRole('textbox', { name: 'Project name' });
      expect(field).toHaveValue('Harbor View Tower');
      expect(field).toHaveAttribute('readonly');
      expect(field).toHaveFocus();
    });

    it('keeps one open at a time, closed by Escape or a press outside', async () => {
      render(
        <>
          <Table columns={columns} rows={rows} locale="en-US" />
          <button type="button">Outside</button>
        </>,
      );
      const open = () =>
        screen.queryAllByRole('textbox').map((field) => field.getAttribute('aria-label'));
      await userEvent.click(cell('Harbor View Tower'));
      await userEvent.click(cell('Mar 10, 2025')); // moves the view
      expect(open()).toEqual(['Start date']);

      await userEvent.keyboard('{Escape}');
      expect(open()).toEqual([]);
      await userEvent.click(cell('Harbor View Tower'));
      await userEvent.click(screen.getByRole('button', { name: 'Outside' }));
      expect(open()).toEqual([]);
    });

    it('does not open an empty cell', async () => {
      render(<Table columns={columns} rows={rows} />);
      const empty = screen.getAllByRole('cell').find((td) => td.textContent === '');
      if (!empty) throw new Error('No empty cell');
      await userEvent.click(empty);
      expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    });

    it('offers ➕ on text cells only, asking for an "equals" filter', async () => {
      const onAddFilter = vi.fn<(filter: Filter) => void>();
      render(<Table columns={columns} rows={rows} locale="en-US" onAddFilter={onAddFilter} />);
      await userEvent.click(cell('48,500,000'));
      expect(screen.queryByRole('button', { name: /to filter/ })).not.toBeInTheDocument();

      await userEvent.click(cell('Harbor View Tower'));
      const add = screen.getByRole('button', {
        name: 'Add Project name: Harbor View Tower to filter',
      });
      expect(add).toHaveAttribute('title', 'Add to filter');
      await userEvent.click(add);
      expect(onAddFilter).toHaveBeenCalledWith({
        columnId: 'name',
        operator: ':',
        value: 'Harbor View Tower',
      });
    });
  });

  describe('email columns', () => {
    const email: Column[] = [{ id: 'email', title: 'Contact email', type: 'email' }];
    const addresses: Row[] = [{ id: 'a', values: { email: 'lena.fischer@example.com' } }];

    it('opens with ✉, a mailto link in a new tab, and keeps ➕', async () => {
      render(<Table columns={email} rows={addresses} onAddFilter={vi.fn()} />);
      expect(screen.getByRole('columnheader')).toHaveTextContent('Contact email email');
      await userEvent.click(screen.getByRole('cell', { name: 'lena.fischer@example.com' }));

      const link = screen.getByRole('link', { name: 'Email lena.fischer@example.com' });
      expect(link).toHaveAttribute('href', 'mailto:lena.fischer@example.com');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByRole('textbox', { name: 'Contact email' })).toHaveFocus();
      expect(screen.getByRole('button', { name: /to filter/ })).toBeInTheDocument();
    });

    it('encodes what could add headers to the message', async () => {
      const odd: Row[] = [{ id: 'a', values: { email: 'a@b.com?cc=x@y.com' } }];
      render(<Table columns={email} rows={odd} />);
      await userEvent.click(screen.getByRole('cell'));
      expect(screen.getByRole('link')).toHaveAttribute('href', 'mailto:a@b.com%3Fcc%3Dx@y.com');
    });

    it('has no ✉ on plain text cells', async () => {
      render(<Table columns={columns} rows={rows} />);
      await userEvent.click(screen.getByRole('cell', { name: 'Harbor View Tower' }));
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });
  });

  describe('dropdown columns', () => {
    const set = { name: 'construction-status', options: ['Planning', 'In progress', 'Completed'] };
    const status: Column[] = [{ id: 'status', title: 'Status', type: 'dropdown', set }];
    const statuses: Row[] = [
      { id: 'a', values: { status: 'In progress' } },
      { id: 'b', values: { status: null } },
      { id: 'c', values: { status: 'Cancelled' } },
    ];
    const options = () =>
      screen.getAllByRole('option').map((option) => ({
        text: option.textContent,
        selected: option.getAttribute('aria-selected'),
      }));
    const empty = () => screen.getAllByRole('cell')[1] ?? document.body;

    it('names the set in the header', () => {
      render(<Table columns={status} rows={statuses} />);
      expect(screen.getByRole('columnheader')).toHaveTextContent(
        'Status dropdown: construction-status',
      );
    });

    it("opens the set's options, the value selected, with ➕ to filter by it", async () => {
      const onAddFilter = vi.fn<(filter: Filter) => void>();
      render(<Table columns={status} rows={statuses} onAddFilter={onAddFilter} />);
      await userEvent.click(screen.getByRole('cell', { name: 'In progress' }));

      const list = screen.getByRole('listbox', { name: 'Status (construction-status)' });
      expect(list).toHaveFocus();
      expect(options()).toEqual([
        { text: 'Planning', selected: 'false' },
        { text: 'In progress', selected: 'true' },
        { text: 'Completed', selected: 'false' },
      ]);
      await userEvent.click(
        screen.getByRole('button', { name: 'Add Status: In progress to filter' }),
      );
      expect(onAddFilter).toHaveBeenCalledWith({
        columnId: 'status',
        operator: ':',
        value: 'In progress',
      });

      await userEvent.click(list); // back from ➕, which takes no Escape (as on text cells)
      await userEvent.keyboard('{Escape}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('opens an empty cell too, nothing selected and no ➕', async () => {
      render(<Table columns={status} rows={statuses} onAddFilter={vi.fn()} />);
      await userEvent.click(empty());
      expect(options().map(({ selected }) => selected)).toEqual(['false', 'false', 'false']);
      expect(screen.queryByRole('button', { name: /to filter/ })).not.toBeInTheDocument();
    });

    it('shows a value missing from the set first, selected', async () => {
      render(<Table columns={status} rows={statuses} />);
      await userEvent.click(screen.getByRole('cell', { name: 'Cancelled' }));
      expect(options()[0]).toEqual({ text: 'Cancelled', selected: 'true' });
      expect(screen.getByRole('option', { name: 'Cancelled' })).toHaveAttribute(
        'title',
        'Not in construction-status',
      );
    });
  });
});
