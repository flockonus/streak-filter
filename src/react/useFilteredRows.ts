import { useEffect, useMemo, useRef, useState } from 'react';
import type { Column, Filter, FilterBatch, Row, ToFilterWorker } from '../core/index.js';

export interface UseFilteredRowsOptions {
  columns: readonly Column[];
  rows: readonly Row[];
  /** Usually straight from `FilterBar`'s `onChange`. */
  filters: readonly Filter[];
}

export interface FilteredRows {
  /** The rows to show. Grows as results stream in, then settles. */
  rows: readonly Row[];
  /** True until every row has been scanned: pass to `FilterBar`'s `busy`. */
  filtering: boolean;
}

/**
 * Filters `rows` in a Web Worker and streams the matches back, so typing stays responsive on
 * large pipelines. With no filters, `rows` is returned as-is and no Worker is started.
 *
 * While a new request runs, the previous results stay on screen until its first batch arrives;
 * from then on the list only grows. Batches are applied at most once per animation frame.
 */
export function useFilteredRows({ columns, rows, filters }: UseFilteredRowsOptions): FilteredRows {
  const request = useMemo(() => ({ columns, rows, filters }), [columns, rows, filters]);
  const [result, setResult] = useState<Result | null>(null);
  const client = useRef<FilterClient | null>(null);

  useEffect(
    () => () => {
      client.current?.dispose();
      client.current = null;
    },
    [],
  );

  useEffect(() => {
    if (request.filters.length === 0) return;
    client.current ??= createFilterClient();
    return client.current.run(request, (matches, done) => {
      setResult({ request, rows: matches, done });
    });
  }, [request]);

  if (filters.length === 0) return { rows, filtering: false };
  if (!result) return { rows, filtering: true };
  return { rows: result.rows, filtering: result.request !== request || !result.done };
}

type Request = UseFilteredRowsOptions;

interface Result {
  request: Request;
  rows: readonly Row[];
  done: boolean;
}

interface FilterClient {
  /** Starts a request; returns a function that stops listening to it. */
  run(request: Request, onUpdate: (rows: readonly Row[], done: boolean) => void): () => void;
  dispose(): void;
}

/** One Worker per hook. Rows go over once per dataset; each request sends only filters. */
function createFilterClient(): FilterClient {
  const worker = new Worker(new URL('../worker/filter.worker.ts', import.meta.url), {
    type: 'module',
    name: 'streak-filter',
  });
  let sent: Pick<Request, 'columns' | 'rows'> | null = null;
  let latest = 0;
  let onBatch: ((batch: FilterBatch) => void) | null = null;
  worker.addEventListener('message', (event: MessageEvent<FilterBatch>) => {
    onBatch?.(event.data);
  });
  const post = (message: ToFilterWorker) => {
    worker.postMessage(message);
  };

  return {
    run({ columns, rows, filters }, onUpdate) {
      if (sent?.columns !== columns || sent.rows !== rows) {
        post({ type: 'rows', columns, rows });
        sent = { columns, rows };
      }
      const id = ++latest;
      post({ type: 'filter', id, filters });

      const matches: Row[] = [];
      let done = false;
      let frame = 0;
      onBatch = (batch) => {
        if (batch.id !== id) return; // an answer to a superseded request
        for (const index of batch.indices) {
          const row = rows[index];
          if (row) matches.push(row);
        }
        done = batch.done;
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          onUpdate(matches.slice(), done);
        });
      };

      return () => {
        onBatch = null;
        cancelAnimationFrame(frame);
      };
    },
    dispose() {
      worker.terminate();
    },
  };
}
