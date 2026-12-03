import { describe, expect, it } from 'vitest';
import type { Filter, FilterOperator } from '../filter.js';
import type { CellValue, Column, Row } from '../types.js';
import { compileFilters } from './compile.js';

const columns: Column[] = [
  { id: 'name', title: 'Name', type: 'text' },
  { id: 'status', title: 'Status', type: 'text' },
  { id: 'budget', title: 'Budget', type: 'number' },
  { id: 'start', title: 'Start', type: 'date' },
];

const day = (iso: string) => Date.parse(iso); // `YYYY-MM-DD` parses as UTC midnight

const rows: Row[] = [
  {
    id: 'a',
    values: {
      name: 'Harbor View',
      status: 'In progress',
      budget: 48500000,
      start: day('2025-03-10'),
    },
  },
  {
    id: 'b',
    values: { name: 'Riverside', status: 'Planning', budget: 12750000, start: day('2027-01-15') },
  },
  { id: 'c', values: { name: 'Old Mill', status: 'planning', budget: null, start: null } },
  { id: 'd', values: { name: 'Coral Bay', status: '  ', budget: 0 } },
];

function run(...filters: [string, FilterOperator, string?][]): string[] {
  const list: Filter[] = filters.map(([columnId, operator, value = '']) => ({
    columnId,
    operator,
    value,
  }));
  const test = compileFilters(columns, list);
  return rows.filter(test).map((row) => row.id);
}

describe('compileFilters', () => {
  it('passes every row with no filters', () => {
    expect(run()).toEqual(['a', 'b', 'c', 'd']);
  });

  describe('text', () => {
    it(': equals, ignoring case', () => {
      expect(run(['status', ':', 'PLANNING'])).toEqual(['b', 'c']);
      expect(run(['status', ':', 'plan'])).toEqual([]);
    });

    it('~ contains, ignoring case', () => {
      expect(run(['name', '~', 'R'])).toEqual(['a', 'b', 'd']);
    });

    it('ignores > and <: text has no order', () => {
      expect(run(['name', '>', 'M'])).toEqual(['a', 'b', 'c', 'd']);
    });
  });

  describe('dropdown', () => {
    it('filters its value as text: : ~ ! $NONE, not > <', () => {
      const set = { name: 'construction-status', options: ['Planning', 'In progress'] };
      const status: Column = { id: 'status', title: 'Status', type: 'dropdown', set };
      const ids = (operator: FilterOperator, value = '') =>
        rows
          .filter(compileFilters([status], [{ columnId: 'status', operator, value }]))
          .map((row) => row.id);
      expect(ids(':', 'planning')).toEqual(['b', 'c']);
      expect(ids('~', 'prog')).toEqual(['a']);
      expect(ids('!', 'Planning')).toEqual(['a', 'd']);
      expect(ids('$NONE')).toEqual(['d']);
      expect(ids('>', 'M')).toEqual(['a', 'b', 'c', 'd']);
    });
  });

  it('filters an email address as text', () => {
    const email: Column = { id: 'name', title: 'Email', type: 'email' };
    const ids = (operator: FilterOperator, value: string) =>
      rows
        .filter(compileFilters([email], [{ columnId: 'name', operator, value }]))
        .map((row) => row.id);
    expect(ids('~', 'r')).toEqual(['a', 'b', 'd']);
    expect(ids('>', 'M')).toEqual(['a', 'b', 'c', 'd']);
  });

  describe('number', () => {
    it(': > < compare by value', () => {
      expect(run(['budget', ':', '12750000'])).toEqual(['b']);
      expect(run(['budget', '>', '20000000'])).toEqual(['a']);
      expect(run(['budget', '<', '20000000'])).toEqual(['b', 'd']);
    });

    it('reads values as the bar sanitises them: separators and letters dropped', () => {
      expect(run(['budget', ':', '12,750,000'])).toEqual(['b']);
      expect(run(['budget', '>', '$20_000_000'])).toEqual(['a']);
    });

    it('~ matches the raw digits', () => {
      expect(run(['budget', '~', '485'])).toEqual(['a']);
    });

    it('skips a value with no number left in it', () => {
      expect(run(['budget', '>', 'lots'])).toEqual(['a', 'b', 'c', 'd']);
      expect(run(['budget', '<', '-'])).toEqual(['a', 'b', 'c', 'd']);
    });
  });

  describe('date (as yyyy-mm-dd hh:mm:ss, UTC)', () => {
    it(': takes any leading part as a period: year, month, day', () => {
      expect(run(['start', ':', '2025'])).toEqual(['a']);
      expect(run(['start', ':', '2025-03'])).toEqual(['a']);
      expect(run(['start', ':', '2025-03-10'])).toEqual(['a']);
      expect(run(['start', ':', '2025-03-10 00:00'])).toEqual(['a']);
      expect(run(['start', ':', '2025-04'])).toEqual([]);
    });

    it('> < compare with the moment a period starts: > 2025 is > 2025-01-01', () => {
      expect(run(['start', '>', '2025'])).toEqual(['a', 'b']);
      expect(run(['start', '>', '2025-03'])).toEqual(['a', 'b']);
      expect(run(['start', '>', '2025-03-09'])).toEqual(['a', 'b']);
      expect(run(['start', '>', '2025-03-10'])).toEqual(['b']); // a is that day's first moment
      expect(run(['start', '>', '2026'])).toEqual(['b']);
      expect(run(['start', '<', '2027-01'])).toEqual(['a']);
      expect(run(['start', '<', '2027'])).toEqual(['a']);
      expect(run(['start', '<', '2025-03-10'])).toEqual([]);
    });

    it('> < complete a part typed only in part with 0s', () => {
      expect(run(['start', '>', '2025-1'])).toEqual(['b']); // October 2025 on
      expect(run(['start', '<', '2025-03-1'])).toEqual([]); // before March 10
      expect(run(['start', '>', '2025-'])).toEqual(['a', 'b']);
    });

    it('~ finds any part', () => {
      expect(run(['start', '~', '03-10'])).toEqual(['a']);
      expect(run(['start', '~', '-01-'])).toEqual(['b']);
    });

    it('a month abbreviation, or its start, matches that month of any year', () => {
      expect(run(['start', ':', 'MAR'])).toEqual(['a']);
      expect(run(['start', '~', 'ja'])).toEqual(['b']);
      expect(run(['start', ':', 'm'])).toEqual(['a']); // mar or may
      expect(run(['start', '!', 'jan'])).toEqual(['a', 'c', 'd']);
    });

    it('skips what is not a date part (letters dropped, nothing left)', () => {
      expect(run(['start', '>', 'mar'])).toEqual(['a', 'b', 'c', 'd']); // months have no order
      expect(run(['start', ':', 'xyz'])).toEqual(['a', 'b', 'c', 'd']);
    });
  });

  describe('empty cells', () => {
    it('$SET and $NONE test the cell, counting blank text as empty', () => {
      expect(run(['status', '$SET'])).toEqual(['a', 'b', 'c']);
      expect(run(['status', '$NONE'])).toEqual(['d']);
      expect(run(['start', '$NONE'])).toEqual(['c', 'd']); // null and missing
    });

    it('never match a value, and are never removed by !', () => {
      expect(run(['budget', '<', '1'])).toEqual(['d']); // 0, not null
      expect(run(['start', '!', '2025-03-10'])).toEqual(['b', 'c', 'd']);
      expect(run(['start', '<', '3000'])).toEqual(['a', 'b']);
    });
  });

  describe('combining', () => {
    it('ORs : and ~ on one column', () => {
      expect(run(['status', ':', 'planning'], ['status', '~', 'progress'])).toEqual([
        'a',
        'b',
        'c',
      ]);
    });

    it('ANDs > and < into a range', () => {
      expect(run(['budget', '>', '1'], ['budget', '<', '20000000'])).toEqual(['b']);
    });

    it('ANDs columns', () => {
      expect(run(['status', ':', 'planning'], ['budget', '$SET'])).toEqual(['b']);
    });

    it('removes ! matches last, whatever else matched', () => {
      expect(run(['status', ':', 'planning'], ['name', '!', 'old mill'])).toEqual(['b']);
      expect(run(['status', ':', 'planning'], ['status', '!', 'Planning'])).toEqual([]);
    });

    it('ignores filters on unknown columns', () => {
      expect(run(['nope', ':', 'x'])).toEqual(['a', 'b', 'c', 'd']);
    });
  });

  it('only reads row data (stray types do not throw)', () => {
    const odd: CellValue = 'n/a';
    const test = compileFilters(columns, [{ columnId: 'budget', operator: '>', value: '1' }]);
    expect(test({ id: 'x', values: { budget: odd } })).toBe(false);
  });
});
