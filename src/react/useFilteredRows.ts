import { useEffect, useMemo, useRef, useState } from 'react';
import type { Column, Filter, FilterBatch, Row, Sort, ToFilterWorker } from '../core/index.js';

export interface UseFilteredRowsOptions {
  columns: readonly Column[];
  rows: readonly Row[];
  /** Usually straight from `FilterBar`'s `onChange`. */
  filters: readonly Filter[];
  /** Usually straight from `Table`'s `onSortChange`. `null` / absent: natural order. */
  sort?: Sort | null | undefined;
  /** Column id, usually straight from `GroupBar`'s `onChange`. `null` / absent: no groups. */
  groupBy?: string | null | undefined;
}

export interface FilteredRows {
  /** The rows to show. Grows as results stream in, then settles. */
  rows: readonly Row[];
  /** True until every row has been scanned: pass to `FilterBar`'s `busy`. */
  filtering: boolean;
  /**
   * The column `rows` are grouped by: pass to `Table`'s `groupBy`. It lags the `groupBy` asked
   * for until the Worker answers, so the table never draws groups over rows not grouped yet.
   */
  groupBy: string | null;
}

/**
 * Filters, sorts and groups `rows` in a Web Worker and streams the matches back in display order,
 * so typing, sorting and grouping stay responsive on large pipelines. With none of them, `rows`
 * is returned as-is and no Worker is started.
 *
 * While a new request runs, the previous results stay on screen until its first batch arrives;
 * from then on the list only grows. Batches are applied at most once per animation frame.
 *
 * Each request leaves two User Timing measures (DevTools → Performance → Timings), from the
 * request to its first batch and to its last: {@link WORKER_FIRST_BATCH} and
 * {@link WORKER_DONE}, whose `detail` is a {@link WorkerTiming}. Nothing goes to the console.
 */
export function useFilteredRows({
  columns,
  rows,
  filters,
  sort = null,
  groupBy = null,
}: UseFilteredRowsOptions): FilteredRows {
  const request = useMemo(
    (): Request => ({ columns, rows, filters, sort, groupBy }),
    [columns, rows, filters, sort, groupBy],
  );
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
    if (isNatural(request)) return;
    client.current ??= createFilterClient();
    return client.current.run(request, (matches, done) => {
      setResult({ request, rows: matches, done });
    });
  }, [request]);

  if (isNatural(request)) {
    // Drop the last result: the next request should keep *these* rows on screen until its
    // first batch, not flash back to whatever was shown before.
    if (result) setResult(null);
    return { rows, filtering: false, groupBy: null };
  }
  if (!result) return { rows, filtering: true, groupBy: null };
  return {
    rows: result.rows,
    filtering: result.request !== request || !result.done,
    groupBy: result.request.groupBy,
  };
}

/** User Timing measure: from posting a request to its first batch arriving. */
export const WORKER_FIRST_BATCH = 'streak-filter: worker first batch';
/** User Timing measure: from posting a request to its last batch arriving. */
export const WORKER_DONE = 'streak-filter: worker done';

/** The `detail` of the Worker measures. */
export interface WorkerTiming {
  /** Rows matched so far (all of them, for {@link WORKER_DONE}). */
  matched: number;
  /** Rows in the dataset. */
  total: number;
}

type Request = Omit<UseFilteredRowsOptions, 'sort' | 'groupBy'> & {
  sort: Sort | null;
  groupBy: string | null;
};

/** Nothing to do: the rows are shown as given. */
function isNatural({ filters, sort, groupBy }: Request): boolean {
  return filters.length === 0 && !sort && !groupBy;
}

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

/** One Worker per hook. Rows go over once per dataset; each request sends only filters, sort, groupBy. */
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
    run({ columns, rows, filters, sort, groupBy }, onUpdate) {
      if (sent?.columns !== columns || sent.rows !== rows) {
        post({ type: 'rows', columns, rows });
        sent = { columns, rows };
      }
      const id = ++latest;
      const posted = performance.now();
      post({ type: 'filter', id, filters, sort, groupBy });

      const matches: Row[] = [];
      let done = false;
      let frame = 0;
      let batches = 0;
      const measure = (name: string) => {
        const detail: WorkerTiming = { matched: matches.length, total: rows.length };
        performance.measure(name, { start: posted, detail });
      };
      onBatch = (batch) => {
        if (batch.id !== id) return; // an answer to a superseded request
        for (const index of batch.indices) {
          const row = rows[index];
          if (row) matches.push(row);
        }
        if (++batches === 1) measure(WORKER_FIRST_BATCH);
        if (batch.done) measure(WORKER_DONE);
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
