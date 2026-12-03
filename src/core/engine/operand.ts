/**
 * What a filter value may contain, per column type. One rule for both sides: the bar drops
 * anything else as it's typed (`sanitizeValue`), and the engine reads values through the same
 * rule, so a value from elsewhere (saved views, an API) means what it would have meant typed.
 */
import type { FilterOperator } from '../filter.js';
import type { ColumnType } from '../types.js';

/** Month abbreviations a date value can name, in month order (index = UTC month). */
export const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;

/** An optional `-`, digits, at most one `.`. */
const NUMBER = /^-?\d*\.?\d*$/;
/** Any part of `yyyy-mm-dd hh:mm:ss`: digits and its separators. */
const DATE_PARTS = /^[\d\-: ]*$/;

/** The beginning of a month abbreviation, case-insensitive: `m`, `ma`, `Mar`. */
function isMonthStart(text: string): boolean {
  const lower = text.toLowerCase();
  return /^[a-z]{1,3}$/.test(lower) && MONTHS.some((month) => month.startsWith(lower));
}

/**
 * Keeps the characters that keep the value valid for the column type, silently dropping the
 * rest: `12a.3.4` → `12.34` on a number, `marc` → `mar` on a date. Text (a dropdown's
 * value, an email address) takes anything.
 * A month name has no order, so `>` / `<` on a date take date parts only.
 */
export function sanitizeValue(type: ColumnType, operator: FilterOperator, text: string): string {
  switch (type) {
    case 'text':
    case 'dropdown':
    case 'email':
      return text;
    case 'number':
      return keepWhile(text, (value) => NUMBER.test(value));
    case 'date': {
      const ordered = operator === '>' || operator === '<';
      return keepWhile(
        text,
        (value) => DATE_PARTS.test(value) || (!ordered && isMonthStart(value)),
      );
    }
  }
}

/** Builds the value one character at a time, skipping any character that would make it invalid. */
function keepWhile(text: string, valid: (value: string) => boolean): string {
  let kept = '';
  for (const char of text) {
    if (valid(kept + char)) kept += char;
  }
  return kept;
}
