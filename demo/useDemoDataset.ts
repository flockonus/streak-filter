import { useEffect, useState } from 'react';
import type { CellValue, Row } from 'streak-filter/core';
import { columns, rows as handWritten } from './data';

/** demo/public/data-10k.json, written by `npm run demo:data`. Its first 30 rows are `handWritten`. */
const FILE = 'data-10k.json';

export interface DemoDataset {
  /** Every row available to show: the 30 hand-written ones until the file has loaded. */
  rows: readonly Row[];
  status: 'loading' | 'ready' | 'failed';
}

/** Rows as positional cells, in the order of `columns` (by id). */
interface DataFile {
  columns: string[];
  rows: CellValue[][];
}

/**
 * Starts downloading the 10,000-row set as the page loads. Nothing is shown from it until the
 * user adds rows, so loading it costs the page nothing but the download.
 */
export function useDemoDataset(): DemoDataset {
  const [state, setState] = useState<DemoDataset>({ rows: handWritten, status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}${FILE}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
        return response.json() as Promise<DataFile>;
      })
      .then((data) => {
        setState({ rows: toRows(data), status: 'ready' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(`Couldn't load ${FILE}`, error);
        setState({ rows: handWritten, status: 'failed' });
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
