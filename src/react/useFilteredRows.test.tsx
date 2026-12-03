import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFilterHost,
  type Column,
  type Filter,
  type FilterBatch,
  type Row,
  type Sort,
  type ToFilterWorker,
} from '../core/index.js';
import { useFilteredRows } from './useFilteredRows.js';

/** Runs the real core host in-thread; messages are async, as across a real Worker. */
class FakeWorker {
  static instances: FakeWorker[] = [];
  readonly received: ToFilterWorker[] = [];
  terminated = false;
  private readonly listeners: ((event: { data: FilterBatch }) => void)[] = [];
  private readonly host = createFilterHost(
    (batch) => {
      setTimeout(() => {
        for (const listener of this.listeners) listener({ data: batch });
      });
    },
    () => new Promise((resolve) => setTimeout(resolve)),
  );

  constructor() {
    FakeWorker.instances.push(this);
  }
  addEventListener(_type: 'message', listener: (event: { data: FilterBatch }) => void) {
    this.listeners.push(listener);
  }
  postMessage(message: ToFilterWorker) {
    this.received.push(message);
    setTimeout(() => void this.host(message));
  }
  terminate() {
    this.terminated = true;
  }
}

const columns: Column[] = [{ id: 'n', title: 'N', type: 'number' }];
const rows: Row[] = Array.from({ length: 2500 }, (_, index) => ({
  id: `r${index}`,
  values: { n: index },
}));

interface ProbeProps {
  filters: Filter[];
  sort?: Sort | null;
  groupBy?: string | null;
}

function Probe({ filters, sort = null, groupBy = null }: ProbeProps) {
  const result = useFilteredRows({ columns, rows, filters, sort, groupBy });
  return (
    <output data-filtering={result.filtering} data-group={result.groupBy ?? ''}>
      {result.rows.length}:{result.rows.at(0)?.id}…{result.rows.at(-1)?.id}
    </output>
  );
}

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useFilteredRows', () => {
  it('returns rows untouched, with no Worker, while there are no filters and no sort', () => {
    render(<Probe filters={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent('2500:r0…r2499');
    expect(screen.getByRole('status')).toHaveAttribute('data-filtering', 'false');
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it('streams matches from the Worker until every row is scanned', async () => {
    const above = [{ columnId: 'n', operator: '>', value: '2000' }] satisfies Filter[];
    render(<Probe filters={above} />);
    expect(screen.getByRole('status')).toHaveAttribute('data-filtering', 'true');

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveAttribute('data-filtering', 'false');
    });
    expect(screen.getByRole('status')).toHaveTextContent('499:r2001…r2499');
  });

  it('sends rows once, then only filters', async () => {
    const { rerender } = render(<Probe filters={[{ columnId: 'n', operator: '<', value: '5' }]} />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('5:r0…r4');
    });
    rerender(<Probe filters={[{ columnId: 'n', operator: '<', value: '3' }]} />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('3:r0…r2');
    });

    const [worker] = FakeWorker.instances;
    expect(worker?.received.map((message) => message.type)).toEqual(['rows', 'filter', 'filter']);
  });

  it('sorts in the Worker, with or without filters', async () => {
    const desc: Sort = { columnId: 'n', direction: 'desc' };
    const { rerender } = render(<Probe filters={[]} sort={desc} />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('2500:r2499…r0');
    });
    rerender(<Probe filters={[{ columnId: 'n', operator: '<', value: '3' }]} sort={desc} />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('3:r2…r0');
    });
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('after natural order, keeps showing it until the next request answers', async () => {
    const desc: Sort = { columnId: 'n', direction: 'desc' };
    const { rerender } = render(<Probe filters={[]} sort={desc} />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('2500:r2499…r0');
    });
    rerender(<Probe filters={[]} />);
    rerender(<Probe filters={[{ columnId: 'n', operator: '<', value: '3' }]} />);
    // Not the sorted result from two requests ago.
    expect(screen.getByRole('status')).toHaveTextContent('2500:r0…r2499');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('3:r0…r2');
    });
  });

  it('groups in the Worker, and reports the grouping only once the rows have it', async () => {
    const desc: Sort = { columnId: 'n', direction: 'desc' };
    render(<Probe filters={[]} sort={desc} groupBy="n" />);
    expect(screen.getByRole('status')).toHaveAttribute('data-group', '');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveAttribute('data-group', 'n');
    });
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('terminates its Worker on unmount', async () => {
    const { unmount } = render(
      <Probe filters={[{ columnId: 'n', operator: '$SET', value: '' }]} />,
    );
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveAttribute('data-filtering', 'false');
    });
    unmount();
    expect(FakeWorker.instances.every((worker) => worker.terminated)).toBe(true);
  });
});
