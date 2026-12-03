import { describe, expect, it } from 'vitest';
import { groupId, groupRows, groupsOnPage, type GroupedRows } from './groups.js';
import type { Column, Row } from './types.js';

const status: Column = { id: 'status', title: 'Status', type: 'text' };

/** Rows already grouped, as the Worker sends them: `sizes` rows per value. */
function grouped(sizes: Record<string, number>): Row[] {
  return Object.entries(sizes).flatMap(([value, size]) =>
    Array.from({ length: size }, (_, index) => ({
      id: `${value}-${index}`,
      values: { status: value === '-' ? null : value },
    })),
  );
}

/** Each slice as "value:rows", "value…" when continued, "value▶" when collapsed. */
function page(view: GroupedRows, start: number, end: number): string[] {
  return groupsOnPage(view, start, end).map(({ group, rows, continued }) => {
    const name = group.value ?? '-';
    if (group.collapsed) return `${name}▶`;
    return `${name}${continued ? '…' : ''}:${rows.length}`;
  });
}

describe('groupId', () => {
  it('identifies a group by value, with empty cells in one group', () => {
    expect(groupId(status, 'Done')).toBe('string:Done');
    expect(groupId(status, null)).toBe('');
    expect(groupId(status, '  ')).toBe('');
  });
});

describe('groupRows', () => {
  it('splits runs and places each header among the shown rows', () => {
    const view = groupRows(grouped({ A: 3, B: 2, C: 4 }), status, ['string:B']);
    expect(view.groups.map((g) => [g.value, g.rows.length, g.collapsed, g.start])).toEqual([
      ['A', 3, false, 0],
      ['B', 2, true, 3],
      ['C', 4, false, 3],
    ]);
    expect(view.shown).toBe(7);
  });

  it('gives a value split into two runs a unique key', () => {
    const rows = [...grouped({ A: 1, B: 1 }), ...grouped({ A: 1 })];
    expect(groupRows(rows, status).groups.map((g) => g.key)).toEqual([
      'string:A',
      'string:B',
      'string:A#1',
    ]);
  });
});

describe('groupsOnPage', () => {
  const rows = grouped({ A: 3, B: 2, C: 4, '-': 1 });

  it('cuts groups at page breaks, marking the rest as continued', () => {
    const view = groupRows(rows, status);
    expect(page(view, 0, 4)).toEqual(['A:3', 'B:1']);
    expect(page(view, 4, 8)).toEqual(['B…:1', 'C:3']);
    expect(page(view, 8, 10)).toEqual(['C…:1', '-:1']);
  });

  it('skips collapsed rows, so pages count only the rows shown', () => {
    const view = groupRows(rows, status, ['string:A']);
    expect(view.shown).toBe(7);
    expect(page(view, 0, 4)).toEqual(['A▶', 'B:2', 'C:2']);
    expect(page(view, 4, 7)).toEqual(['C…:2', '-:1']);
  });

  it('opens the next page with a collapsed header at a page break, and closes the last', () => {
    const view = groupRows(rows, status, ['string:C', '']);
    expect(view.shown).toBe(5);
    expect(page(view, 0, 3)).toEqual(['A:3']);
    expect(page(view, 3, 5)).toEqual(['B:2', 'C▶', '-▶']);
  });

  it('shows every header on one empty page when all are collapsed', () => {
    const view = groupRows(rows, status, ['string:A', 'string:B', 'string:C', '']);
    expect(page(view, 0, 0)).toEqual(['A▶', 'B▶', 'C▶', '-▶']);
  });
});
