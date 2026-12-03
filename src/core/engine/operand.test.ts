import { describe, expect, it } from 'vitest';
import { sanitizeValue } from './operand.js';

describe('sanitizeValue', () => {
  it('leaves text alone', () => {
    expect(sanitizeValue('text', ':', ' Any thing! ')).toBe(' Any thing! ');
  });

  it('numbers: an optional leading -, digits, one . at most', () => {
    expect(sanitizeValue('number', ':', '-12.5')).toBe('-12.5');
    expect(sanitizeValue('number', ':', '1,000_000')).toBe('1000000');
    expect(sanitizeValue('number', '>', '$ 12k')).toBe('12');
    expect(sanitizeValue('number', ':', '1.2.3')).toBe('1.23');
    expect(sanitizeValue('number', ':', '5-3')).toBe('53');
    expect(sanitizeValue('number', '~', 'abc')).toBe('');
  });

  it('dates: any part of yyyy-mm-dd hh:mm:ss', () => {
    expect(sanitizeValue('date', ':', '2026-03-10 14:30:00')).toBe('2026-03-10 14:30:00');
    expect(sanitizeValue('date', '>', '2026/03.10')).toBe('20260310');
    expect(sanitizeValue('date', '~', '03-10')).toBe('03-10');
  });

  it('dates: or a month abbreviation, case-insensitive, except for > <', () => {
    expect(sanitizeValue('date', ':', 'Mar')).toBe('Mar');
    expect(sanitizeValue('date', '~', 'ma')).toBe('ma');
    expect(sanitizeValue('date', '!', 'march')).toBe('mar');
    expect(sanitizeValue('date', ':', 'xyz')).toBe('');
    expect(sanitizeValue('date', ':', 'mar 2026')).toBe('mar');
    expect(sanitizeValue('date', ':', '2026 mar')).toBe('2026 ');
    expect(sanitizeValue('date', '>', 'mar')).toBe('');
  });
});
