import { describe, expect, it } from 'vitest';
import { nextSort } from './sort.js';

describe('nextSort', () => {
  it('cycles a column descending → ascending → none', () => {
    const desc = nextSort(null, 'budget');
    expect(desc).toEqual({ columnId: 'budget', direction: 'desc' });
    const asc = nextSort(desc, 'budget');
    expect(asc).toEqual({ columnId: 'budget', direction: 'asc' });
    expect(nextSort(asc, 'budget')).toBeNull();
  });

  it('starts another column at descending, replacing the current sort', () => {
    expect(nextSort({ columnId: 'budget', direction: 'asc' }, 'city')).toEqual({
      columnId: 'city',
      direction: 'desc',
    });
  });
});
