import { describe, expect, it } from 'vitest';
import type { CellValue, Column, ColumnType, Row } from '../types.js';
import { sortOrder } from './order.js';

const column = (type: ColumnType): Column => ({ id: 'v', title: 'V', type });
const rowsOf = (values: (CellValue | undefined)[]): Row[] =>
  values.map((value, index) => ({
    id: String(index),
    values: value === undefined ? {} : { v: value },
  }));
const sorted = (type: ColumnType, values: (CellValue | undefined)[], direction: 'asc' | 'desc') => [
  ...sortOrder(rowsOf(values), column(type), direction),
];

describe('sortOrder', () => {
  it('sorts numbers by value, both ways', () => {
    const values = [10, -2, 3.5, 0];
    expect(sorted('number', values, 'asc')).toEqual([1, 3, 2, 0]);
    expect(sorted('number', values, 'desc')).toEqual([0, 2, 3, 1]);
  });

  it('sorts dates (epoch ms) by time', () => {
    const values = [Date.UTC(2026, 2, 1), Date.UTC(1999, 0, 1), Date.UTC(2026, 0, 1)];
    expect(sorted('date', values, 'asc')).toEqual([1, 2, 0]);
  });

  it('sorts text by locale, ignoring case, with numbers inside text in numeric order', () => {
    const values = ['tower 10', 'Tower 2', 'apple', 'Banana'];
    expect(sorted('text', values, 'asc')).toEqual([2, 3, 1, 0]);
  });

  it('puts empty cells last in both directions, in natural order', () => {
    const values = [null, 2, '  ', 1, undefined];
    expect(sorted('number', values, 'asc')).toEqual([3, 1, 0, 2, 4]);
    expect(sorted('number', values, 'desc')).toEqual([1, 3, 0, 2, 4]);
    expect(sorted('text', ['b', '', 'a'], 'desc')).toEqual([0, 2, 1]);
  });

  it('keeps ties in natural order in both directions', () => {
    const values = [1, 2, 1, 2];
    expect(sorted('number', values, 'asc')).toEqual([0, 2, 1, 3]);
    expect(sorted('number', values, 'desc')).toEqual([1, 3, 0, 2]);
  });
});
