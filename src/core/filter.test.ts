import { describe, expect, it } from 'vitest';
import { conflicts, isFilterOperator, operatorsFor, operatorsNamed, takesValue } from './filter.js';

describe('operatorsFor', () => {
  it('offers no ordering operators for text', () => {
    expect(operatorsFor('text')).toEqual([':', '~', '!', '$SET', '$NONE']);
  });

  it('offers every operator for numbers and dates, equality first', () => {
    expect(operatorsFor('number')).toEqual([':', '>', '<', '~', '!', '$SET', '$NONE']);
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

describe('word operators', () => {
  it('take no value', () => {
    expect(takesValue('$SET')).toBe(false);
    expect(takesValue('$NONE')).toBe(false);
    expect(takesValue(':')).toBe(true);
  });

  it('are found by name or alias prefix, case-insensitively', () => {
    const all = operatorsFor('number');
    expect(operatorsNamed('$', all)).toEqual(['$SET', '$NONE']);
    expect(operatorsNamed('$s', all)).toEqual(['$SET']);
    expect(operatorsNamed('$nul', all)).toEqual(['$NONE']);
    expect(operatorsNamed('$x', all)).toEqual([]);
    expect(operatorsNamed('$', [':', '$SET'])).toEqual(['$SET']);
  });

  it('$NONE conflicts with everything on its column', () => {
    expect(conflicts('$NONE', ':')).toBe(true);
    expect(conflicts('$SET', '$NONE')).toBe(true);
    expect(conflicts('$SET', ':')).toBe(false);
  });
});

describe('conflicts', () => {
  it('makes > < $SET $NONE one per column', () => {
    for (const operator of ['>', '<', '$SET', '$NONE'] as const) {
      expect(conflicts(operator, operator)).toBe(true);
    }
    expect(conflicts('>', '<')).toBe(false);
  });

  it('lets equals, contains and not equal repeat', () => {
    for (const operator of [':', '~', '!'] as const) {
      expect(conflicts(operator, operator)).toBe(false);
    }
  });
});
