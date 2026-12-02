/**
 * Sort model: one column at a time, or none (rows in their natural order).
 * Plain data (structured-clone safe), so it travels to the Worker with the filters.
 */

export type SortDirection = 'desc' | 'asc';

export interface Sort {
  columnId: string;
  direction: SortDirection;
}

/**
 * The sort after clicking a column's header. Each column cycles
 * descending → ascending → none; clicking another column starts it at descending.
 */
export function nextSort(current: Sort | null, columnId: string): Sort | null {
  if (current?.columnId !== columnId) return { columnId, direction: 'desc' };
  return current.direction === 'desc' ? { columnId, direction: 'asc' } : null;
}
