import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pager } from './Pager.js';

describe('Pager', () => {
  it('shows the rows on the page out of the total', () => {
    render(<Pager page={1} pageSize={100} total={9412} onPageChange={vi.fn()} locale="en-US" />);
    expect(screen.getByText('101–200 of 9,412')).toBeInTheDocument();
  });

  it('says so when nothing matches', () => {
    render(<Pager page={0} pageSize={100} total={0} onPageChange={vi.fn()} />);
    expect(screen.getByText('No rows')).toBeInTheDocument();
  });

  it('keeps room for the widest text, so the arrows stay put', () => {
    const { container, rerender } = render(
      <Pager page={0} pageSize={100} total={42} onPageChange={vi.fn()} locale="en-US" />,
    );
    const sizer = () => container.querySelector('[aria-hidden="true"]')?.textContent;
    expect(sizer()).toBe('10,000–10,000 of 10,000');
    rerender(
      <Pager page={0} pageSize={100} total={123456} onPageChange={vi.fn()} locale="en-US" />,
    );
    expect(sizer()).toBe('123,456–123,456 of 123,456');
  });

  it('asks for the previous and next pages', async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(<Pager page={1} pageSize={100} total={250} onPageChange={onPageChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(onPageChange).toHaveBeenLastCalledWith(0);
  });

  it('keeps the edge buttons focusable but inert', async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(<Pager page={2} pageSize={100} total={250} onPageChange={onPageChange} />);
    const next = screen.getByRole('button', { name: 'Next page' });
    expect(next).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(next);
    expect(onPageChange).not.toHaveBeenCalled();
    expect(next).toHaveFocus();
  });

  describe('shortcuts', () => {
    it('pages with [ and ] from anywhere on the document', async () => {
      const onPageChange = vi.fn<(page: number) => void>();
      render(<Pager page={1} pageSize={100} total={250} onPageChange={onPageChange} shortcuts />);
      await userEvent.keyboard(']');
      expect(onPageChange).toHaveBeenLastCalledWith(2);
      await userEvent.keyboard('[['); // `[[` is a literal [ in user-event
      expect(onPageChange).toHaveBeenLastCalledWith(0);
    });

    it('leaves the keys alone while typing in a field', async () => {
      const onPageChange = vi.fn<(page: number) => void>();
      render(
        <>
          <input aria-label="Notes" />
          <Pager page={1} pageSize={100} total={250} onPageChange={onPageChange} shortcuts />
        </>,
      );
      await userEvent.type(screen.getByRole('textbox', { name: 'Notes' }), '[[]');
      expect(onPageChange).not.toHaveBeenCalled();
      expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('[]');
    });

    it('still pages from a read-only field, which takes no typing', async () => {
      const onPageChange = vi.fn<(page: number) => void>();
      render(
        <>
          <textarea aria-label="Cell" readOnly defaultValue="Harbor View Tower" />
          <Pager page={1} pageSize={100} total={250} onPageChange={onPageChange} shortcuts />
        </>,
      );
      screen.getByRole('textbox', { name: 'Cell' }).focus();
      await userEvent.keyboard(']');
      expect(onPageChange).toHaveBeenLastCalledWith(2);
    });

    it('ignores the keys with a modifier, at the edges, and when off', async () => {
      const onPageChange = vi.fn<(page: number) => void>();
      const { rerender } = render(
        <Pager page={0} pageSize={100} total={250} onPageChange={onPageChange} shortcuts />,
      );
      await userEvent.keyboard('{Meta>}]{/Meta}');
      await userEvent.keyboard('[['); // already on the first page
      rerender(<Pager page={0} pageSize={100} total={250} onPageChange={onPageChange} />);
      await userEvent.keyboard(']');
      expect(onPageChange).not.toHaveBeenCalled();
    });
  });
});
