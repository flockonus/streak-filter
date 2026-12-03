/**
 * The filtering side of the Worker protocol, written against injected `post` / `pause` so it
 * stays plain TS (tested in Node). `src/worker/filter.worker.ts` binds it to the real Worker.
 *
 * This simulates the backend: rows are sent once per dataset, then each request carries only
 * filters, a sort and a grouping, and results stream back as row indices, one batch per
 * `SCAN_CHUNK` rows scanned. Rows are scanned in display order (grouped, sorted within each
 * group), so the batches arrive in that order.
 */
import type { Filter } from '../filter.js';
import type { Sort } from '../sort.js';
import type { Column, Row } from '../types.js';
import { compileFilters } from './compile.js';
import { sortOrder } from './order.js';
import { SCAN_CHUNK, scanRows } from './scan.js';

export type ToFilterWorker =
  /** The dataset. Structured-cloned once, then kept by the worker for every request. */
  | { type: 'rows'; columns: readonly Column[]; rows: readonly Row[] }
  /**
   * Filter, sort and group the dataset (`null`: natural order, no groups). A newer request
   * supersedes this one.
   */
  | {
      type: 'filter';
      id: number;
      filters: readonly Filter[];
      sort: Sort | null;
      /** Column id: rows with the same value in it come out together. */
      groupBy: string | null;
    };

export interface FilterBatch {
  type: 'batch';
  /** The request this batch answers. */
  id: number;
  /** Indices (into the `rows` sent) of the matches in this chunk, in display order. */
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
  /** Row orders, computed on first use and kept until the dataset changes. */
  const orders = new Map<string, Uint32Array>();
  function cached(key: string, compute: () => Uint32Array): Uint32Array {
    let order = orders.get(key);
    if (!order) orders.set(key, (order = compute()));
    return order;
  }

  /**
   * The display order for a request; `undefined` for natural order. Groups come in ascending
   * order of their value (empty last), or in the sort's direction when sorting by the grouped
   * column. Within a group, rows keep the sort.
   */
  function orderFor(sort: Sort | null, groupBy: string | null): Uint32Array | undefined {
    const sortColumn = sort && columns.find(({ id }) => id === sort.columnId);
    const sorted =
      sort && sortColumn
        ? cached(`sort ${sort.columnId} ${sort.direction}`, () =>
            sortOrder(rows, sortColumn, sort.direction),
          )
        : undefined;
    const groupColumn = columns.find(({ id }) => id === groupBy);
    if (!groupColumn || (sorted && sort?.columnId === groupBy)) return sorted;
    return cached(
      `group ${groupColumn.id} within ${sort ? `${sort.columnId} ${sort.direction}` : 'natural'}`,
      () => sortOrder(rows, groupColumn, 'asc', sorted),
    );
  }

  return async (message) => {
    if (message.type === 'rows') {
      ({ columns, rows } = message);
      orders.clear();
      return;
    }

    const { id } = message;
    latest = id;
    const data = rows;
    const total = data.length;
    const test = compileFilters(columns, message.filters);
    const order = orderFor(message.sort, message.groupBy);

    let scanned = 0;
    for (const indices of scanRows(data, test, order)) {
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
