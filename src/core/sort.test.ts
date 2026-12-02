import { describe, expect, it } from 'vitest';
import { nextSort } from './sort.js';

describe('nextSort', () => {
  it('cycles a column ascending → descending → none', () => {
    const asc = nextSort(null, 'budget');
    expect(asc).toEqual({ columnId: 'budget', direction: 'asc' });
    const desc = nextSort(asc, 'budget');
    expect(desc).toEqual({ columnId: 'budget', direction: 'desc' });
    expect(nextSort(desc, 'budget')).toBeNull();
  });

  it('starts another column at ascending, replacing the current sort', () => {
    expect(nextSort({ columnId: 'budget', direction: 'desc' }, 'city')).toEqual({
      columnId: 'city',
      direction: 'asc',
    });
  });
});
