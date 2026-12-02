import { describe, expect, it } from 'vitest';
import { isFilterOperator, operatorsFor } from './filter.js';

describe('operatorsFor', () => {
  it('offers no ordering operators for text', () => {
    expect(operatorsFor('text')).toEqual([':', '~', '!']);
  });

  it('offers every operator for numbers and dates, equality first', () => {
    expect(operatorsFor('number')).toEqual([':', '>', '<', '~', '!']);
    expect(operatorsFor('date')).toEqual(operatorsFor('number'));
  });
});

describe('isFilterOperator', () => {
  it('accepts operator characters only', () => {
    expect(isFilterOperator('>')).toBe(true);
    expect(isFilterOperator('=')).toBe(false);
    expect(isFilterOperator('')).toBe(false);
  });
});
