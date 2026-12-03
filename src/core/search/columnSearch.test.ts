import { describe, expect, it } from 'vitest';
import type { Column } from '../types.js';
import { createColumnSearch } from './columnSearch.js';
import { isAdjacentKey } from './qwerty.js';

const titles = [
  'Status',
  'Start date',
  'Site lead',
  'Cost to date',
  'Last inspection',
  'São Paulo office',
  'クレーン Cranes',
];
const columns: Column[] = titles.map((title, i) => ({ id: `c${i}`, title, type: 'text' }));
const search = createColumnSearch(columns);

/** `{ title: score }` for a query, best first. */
const scores = (query: string) =>
  search(query).map(({ column, score }) => [column.title, Number(score.toFixed(3))]);
const scoreOf = (query: string, title: string) =>
  search(query).find((match) => match.column.title === title)?.score;

describe('createColumnSearch', () => {
  it('scores an exact title prefix 1, case-insensitively', () => {
    expect(scoreOf('STA', 'Status')).toBe(1);
    expect(scoreOf('sta', 'Start date')).toBe(1);
  });

  it('scores the prefix of a later word 0.95', () => {
    expect(scores('date').slice(0, 2)).toEqual([
      ['Start date', 0.95],
      ['Cost to date', 0.95],
    ]);
  });

  it('scores a QWERTY fat-finger slip 0.9', () => {
    expect(scoreOf('ststus', 'Status')).toBeCloseTo(0.9); // s↔a are neighbours
  });

  it('scores a wrong, missing, extra or swapped letter 0.8', () => {
    expect(scoreOf('stbtus', 'Status')).toBeCloseTo(0.8);
    expect(scoreOf('satus', 'Status')).toBeCloseTo(0.8);
    expect(scoreOf('staatus', 'Status')).toBeCloseTo(0.8);
    expect(scoreOf('sattus', 'Status')).toBeCloseTo(0.8);
  });

  it('halves the score for a match inside a word, typos included', () => {
    expect(scoreOf('spec', 'Last inspection')).toBe(0.5);
    expect(scoreOf('spwc', 'Last inspection')).toBeCloseTo(0.45);
  });

  it('matches only title and word starts for a single character', () => {
    expect(scores('s')).toEqual([
      ['Status', 1],
      ['Start date', 1],
      ['Site lead', 1],
      ['São Paulo office', 1],
    ]);
  });

  it('allows one typo up to 4 characters, two from 5', () => {
    expect(scoreOf('sxzt', 'Start date')).toBeUndefined();
    expect(scoreOf('stzrp', 'Start date')).toBeCloseTo(0.7); // z↔a neighbours, p→t wrong
  });

  it('requires the first character to match at the anchor', () => {
    expect(scoreOf('dtatus', 'Status')).toBeUndefined();
  });

  it('ranks best first and lists each column once', () => {
    const results = search('st');
    expect(results.map((m) => m.score)).toEqual(results.map((m) => m.score).sort((a, b) => b - a));
    expect(new Set(results.map((m) => m.column.id)).size).toBe(results.length);
    expect(results[0]?.column.title).toBe('Status');
  });

  it('ignores accents and returns the span in the original title', () => {
    const [match] = search('sao');
    expect(match).toMatchObject({ score: 1, start: 0, end: 3 });
    expect(scoreOf('paulo', 'São Paulo office')).toBe(0.95);
  });

  it('maps spans correctly past non-Latin text', () => {
    const [match] = search('cra');
    expect(match?.column.title.slice(match.start, match.end)).toBe('Cra');
  });

  it('returns every column, in order, for an empty query', () => {
    expect(search('  ').map((m) => m.column.title)).toEqual(titles);
  });
});

describe('isAdjacentKey', () => {
  it('knows staggered-row neighbours', () => {
    expect(['f', 'h', 't', 'y', 'v', 'b'].every((key) => isAdjacentKey('g', key))).toBe(true);
    expect(isAdjacentKey('g', 'r')).toBe(false);
    expect(isAdjacentKey('g', 'n')).toBe(false);
    expect(isAdjacentKey('q', '1')).toBe(true);
  });
});
