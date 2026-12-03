import { describe, expect, it } from 'vitest';
import { pageRange } from './page.js';

describe('pageRange', () => {
  it('slices full pages, then a short last one', () => {
    expect(pageRange(0, 100, 250)).toEqual({ page: 0, pageCount: 3, start: 0, end: 100 });
    expect(pageRange(2, 100, 250)).toEqual({ page: 2, pageCount: 3, start: 200, end: 250 });
  });

  it('clamps a page past the end to the last page, and below 0 to the first', () => {
    expect(pageRange(9, 100, 250)).toEqual({ page: 2, pageCount: 3, start: 200, end: 250 });
    expect(pageRange(-1, 100, 250)).toEqual({ page: 0, pageCount: 3, start: 0, end: 100 });
  });

  it('has one empty page when there are no rows', () => {
    expect(pageRange(3, 100, 0)).toEqual({ page: 0, pageCount: 1, start: 0, end: 0 });
  });
});
