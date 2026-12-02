/**
 * The filtering side of the Worker protocol, written against injected `post` / `pause` so it
 * stays plain TS (tested in Node). `src/worker/filter.worker.ts` binds it to the real Worker.
 *
 * This simulates the backend: rows are sent once per dataset, then each request carries only
 * filters, and results stream back as row indices, one batch per `SCAN_CHUNK` rows scanned.
 */
import type { Filter } from '../filter.js';
import type { Column, Row } from '../types.js';
import { compileFilters } from './compile.js';
import { SCAN_CHUNK, scanRows } from './scan.js';

export type ToFilterWorker =
  /** The dataset. Structured-cloned once, then kept by the worker for every request. */
  | { type: 'rows'; columns: readonly Column[]; rows: readonly Row[] }
  /** Filter the dataset. A newer request supersedes this one. */
  | { type: 'filter'; id: number; filters: readonly Filter[] };

export interface FilterBatch {
  type: 'batch';
  /** The request this batch answers. */
  id: number;
  /** Indices (into the `rows` sent) of the matches in this chunk, in row order. */
  indices: Uint32Array;
  /** Rows scanned so far, out of `total`. */
  scanned: number;
  total: number;
  done: boolean;
}

export function createFilterHost(
  post: (batch: FilterBatch) => void,
  /** Yields to the event loop, so a newer request can arrive between chunks. */
  pause: () => Promise<void>,
): (message: ToFilterWorker) => Promise<void> {
  let columns: readonly Column[] = [];
  let rows: readonly Row[] = [];
  let latest = 0;

  return async (message) => {
    if (message.type === 'rows') {
      ({ columns, rows } = message);
      return;
    }

    const { id } = message;
    latest = id;
    const data = rows;
    const total = data.length;
    const test = compileFilters(columns, message.filters);

    let scanned = 0;
    for (const indices of scanRows(data, test)) {
      if (id !== latest) return;
      scanned = Math.min(scanned + SCAN_CHUNK, total);
      const done = scanned === total;
      post({ type: 'batch', id, indices, scanned, total, done });
      if (!done) await pause();
    }
    if (total === 0) {
      post({ type: 'batch', id, indices: new Uint32Array(0), scanned, total, done: true });
    }
  };
}
