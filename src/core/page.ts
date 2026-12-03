/**
 * Pagination arithmetic, shared by the table (which rows to draw) and the pager (what to say).
 * Pages are 0-based.
 */

export interface PageRange {
  /** `page`, clamped to the pages that exist (0 when there are no rows). */
  page: number;
  /** At least 1, so an empty result still reads "page 1 of 1". */
  pageCount: number;
  /** First row on the page (inclusive). */
  start: number;
  /** Last row on the page (exclusive); `start === end` when there are no rows. */
  end: number;
}

/**
 * The rows `page` covers out of `total`. A page past the end shows the last page, so a page
 * number held by the host never points at nothing while results shrink or stream in.
 */
export function pageRange(page: number, pageSize: number, total: number): PageRange {
  const size = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(total / size));
  const clamped = Math.min(Math.max(0, Math.floor(page)), pageCount - 1);
  const start = clamped * size;
  return { page: clamped, pageCount, start, end: Math.min(start + size, total) };
}
