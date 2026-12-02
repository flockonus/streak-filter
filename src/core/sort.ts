/**
 * Sort model: one column at a time, or none (rows in their natural order).
 * Plain data (structured-clone safe), so it travels to the Worker with the filters.
 */

export type SortDirection = 'asc' | 'desc';

export interface Sort {
  columnId: string;
  direction: SortDirection;
}

/**
 * The sort after clicking a column's header. Each column cycles
 * ascending → descending → none; clicking another column starts it at ascending.
 */
export function nextSort(current: Sort | null, columnId: string): Sort | null {
  if (current?.columnId !== columnId) return { columnId, direction: 'asc' };
  return current.direction === 'asc' ? { columnId, direction: 'desc' } : null;
}
