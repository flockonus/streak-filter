import type { Row } from '../types.js';
import type { RowTest } from './compile.js';

/** Rows scanned per batch: small enough that the first results show at once. */
export const SCAN_CHUNK = 1000;

/**
 * Scans `rows` one chunk at a time, yielding the indices of the matching rows in each chunk
 * (an empty batch still reports progress). The `Uint32Array`s are right-sized and own their
 * buffer, so they can be transferred to another thread without copying.
 */
export function* scanRows(
  rows: readonly Row[],
  test: RowTest,
  chunk = SCAN_CHUNK,
): Generator<Uint32Array, void, undefined> {
  const hits = new Uint32Array(chunk);
  for (let start = 0; start < rows.length; start += chunk) {
    const end = Math.min(start + chunk, rows.length);
    let count = 0;
    for (let index = start; index < end; index++) {
      const row = rows[index];
      if (row && test(row)) hits[count++] = index;
    }
    yield hits.slice(0, count);
  }
}
