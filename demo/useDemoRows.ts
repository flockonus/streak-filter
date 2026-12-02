import { startTransition, useEffect, useState } from 'react';
import type { CellValue, Row } from 'streak-filter/core';
import { columns, rows as handWritten } from './data';

/**
 * `?data=10k` loads demo/public/data-10k.json (written by `npm run demo:data`). Its first 30
 * rows are the hand-written ones, so those show while it loads, and stay if it fails.
 */
const DATASETS: Partial<Record<string, string>> = { '10k': 'data-10k.json' };
const file = DATASETS[new URLSearchParams(location.search).get('data') ?? ''];

export interface DemoRows {
  rows: readonly Row[];
  status: 'loading' | 'ready' | 'failed';
  /** The dataset requested, for messages. */
  file: string | undefined;
}

/** Rows as positional cells, in the order of `columns` (by id). */
interface DataFile {
  columns: string[];
  rows: CellValue[][];
}

export function useDemoRows(): DemoRows {
  const [state, setState] = useState<DemoRows>({
    rows: handWritten,
    status: file ? 'loading' : 'ready',
    file,
  });

  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}${file}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
        return response.json() as Promise<DataFile>;
      })
      .then((data) => {
        const rows = toRows(data);
        // A transition: rendering 10k rows mustn't block typing in the filter bar.
        startTransition(() => {
          setState({ rows, status: 'ready', file });
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(`Couldn't load ${file}`, error);
        setState({ rows: handWritten, status: 'failed', file });
      });
    return () => {
      controller.abort();
    };
  }, []);

  return state;
}

function toRows(data: DataFile): Row[] {
  const ids = columns.map((column) => column.id);
  if (data.columns.join() !== ids.join()) {
    throw new Error(`Columns don't match demo/data.ts: ${data.columns.join(', ')}`);
  }
  return data.rows.map((cells, index) => ({
    id: `box-${index + 1}`,
    values: Object.fromEntries(ids.map((id, i) => [id, cells[i] ?? null])),
  }));
}
