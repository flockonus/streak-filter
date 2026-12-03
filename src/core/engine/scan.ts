import type { Row } from '../types.js';
import type { RowTest } from './compile.js';

/** Rows scanned per batch: small enough that the first results show at once. */
export const SCAN_CHUNK = 1000;

/**
 * Scans `rows` one chunk at a time, yielding the indices of the matching rows in each chunk
 * (an empty batch still reports progress). Rows are visited in `order` when given (a sort, from
 * `sortOrder`), otherwise in natural order; either way, the indices come out in that order.
 * The `Uint32Array`s are right-sized and own their buffer, so they can be transferred to
 * another thread without copying.
 */
export function* scanRows(
  rows: readonly Row[],
  test: RowTest,
  order?: Uint32Array,
  chunk = SCAN_CHUNK,
): Generator<Uint32Array, void, undefined> {
  const hits = new Uint32Array(chunk);
  for (let start = 0; start < rows.length; start += chunk) {
    const end = Math.min(start + chunk, rows.length);
    let count = 0;
    for (let position = start; position < end; position++) {
      const index = order ? (order[position] ?? position) : position;
      const row = rows[index];
      if (row && test(row)) hits[count++] = index;
    }
    yield hits.slice(0, count);
  }
}
