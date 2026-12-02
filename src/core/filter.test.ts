import { describe, expect, it } from 'vitest';
import { availableOperators, isFilterOperator, operatorsFor } from './filter.js';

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

describe('availableOperators', () => {
  it('drops > and < once the column has them', () => {
    expect(availableOperators('number', ['>'])).toEqual([':', '<', '~', '!']);
    expect(availableOperators('date', ['>', '<'])).toEqual([':', '~', '!']);
  });

  it('keeps equals, contains and not equal however often they are used', () => {
    expect(availableOperators('text', [':', '~', '!', ':'])).toEqual([':', '~', '!']);
  });
});
