import type { Column } from '../types.js';
import { isAdjacentKey } from './qwerty.js';

/**
 * Typo-tolerant column lookup for the filter bar's autocomplete.
 *
 * A query matches a title at an *anchor*: the title start, a word start, or (from 2 characters)
 * anywhere inside a word. The anchor sets the best possible score; typos then take a share off:
 *
 *   exact prefix of the title   1.00      fat-finger (QWERTY neighbour) slip   −0.1 each
 *   prefix of a later word      0.95  ×   wrong / missing / extra / swapped    −0.2 each
 *   inside a word ("contains")  0.50
 *
 * The first query character must match exactly at the anchor. That keeps every result
 * explainable (typing more only ever narrows what one character showed) and stops 2–3 character
 * queries from fuzzily matching almost every title.
 */

const ANCHOR_WEIGHT = { title: 1, word: 0.95, contains: 0.5 } as const;

/** Edit costs in tenths of a point (integers, so budgets compare exactly). */
const ADJACENT_KEY_COST = 1;
const EDIT_COST = 2;

/** How many typos a query of this length may contain, in cost units. */
function typoBudget(queryLength: number): number {
  if (queryLength < 2) return 0;
  return queryLength < 5 ? EDIT_COST : 2 * EDIT_COST;
}

export interface ColumnMatch {
  column: Column;
  /** 0–1: 1 is an exact prefix of the title. */
  score: number;
  /** Matched span in `column.title` (UTF-16 offsets, end exclusive), for highlighting. */
  start: number;
  end: number;
}

/**
 * Indexes the columns once and returns a search function to call per keystroke.
 * Results are best first; equal scores keep column order. Each column appears at most once.
 * An empty query matches every column, in order.
 */
export function createColumnSearch(columns: readonly Column[]): (query: string) => ColumnMatch[] {
  const indexed = columns.map((column) => {
    const folded = fold(column.title);
    return { column, folded, wordStarts: findWordStarts(folded.text) };
  });

  return (query) => {
    const q = fold(query.trim()).text;
    if (!q) return columns.map((column) => ({ column, score: 1, start: 0, end: 0 }));

    const budget = typoBudget(q.length);
    const matches: ColumnMatch[] = [];

    for (const { column, folded, wordStarts } of indexed) {
      let best: ColumnMatch | undefined;

      for (
        let at = folded.text.indexOf(q.charAt(0));
        at !== -1;
        at = folded.text.indexOf(q.charAt(0), at + 1)
      ) {
        const anchor = at === 0 ? 'title' : wordStarts.has(at) ? 'word' : 'contains';
        if (anchor === 'contains' && q.length < 2) continue;

        const rest = matchRest(q.slice(1), folded.text, at + 1, budget);
        if (!rest) continue;

        const score = (ANCHOR_WEIGHT[anchor] * (10 - rest.cost)) / 10;
        if (best && score <= best.score) continue;

        const last = at + rest.length; // folded index of the last matched unit
        best = { column, score, start: folded.start[at] ?? 0, end: folded.end[last] ?? 0 };
        if (score === 1) break;
      }

      if (best) matches.push(best);
    }

    // Array#sort is stable, so ties stay in column order.
    return matches.sort((a, b) => b.score - a.score);
  };
}

/**
 * Weighted edit distance between `rest` (the query after its anchored first character) and the
 * best-matching run of `text` starting at `from` — i.e. an approximate *prefix* match.
 * Returns the cost and how many characters of `text` were consumed, or null if over budget.
 */
function matchRest(
  rest: string,
  text: string,
  from: number,
  budget: number,
): { cost: number; length: number } | null {
  // The title can't usefully run longer than the query plus the letters it may be missing.
  const width = Math.min(text.length - from, rest.length + budget / EDIT_COST);
  const cols = width + 1;
  // d[i][j]: cost of matching rest[0, i) against text[from, from + j), flattened.
  const d = new Array<number>((rest.length + 1) * cols).fill(0);
  const cell = (i: number, j: number) => d[i * cols + j] ?? Infinity;

  for (let j = 0; j <= width; j++) d[j] = j * EDIT_COST;

  for (let i = 1; i <= rest.length; i++) {
    const q = rest.charAt(i - 1);
    d[i * cols] = i * EDIT_COST;
    let rowMin = i * EDIT_COST;

    for (let j = 1; j <= width; j++) {
      const t = text.charAt(from + j - 1);
      let cost = Math.min(
        cell(i - 1, j) + EDIT_COST, // query has an extra letter
        cell(i, j - 1) + EDIT_COST, // query is missing a letter
        cell(i - 1, j - 1) + substitutionCost(q, t),
      );
      // Swapped neighbours ("sattus"), counted as one edit.
      if (i > 1 && j > 1 && q === text.charAt(from + j - 2) && rest.charAt(i - 2) === t) {
        cost = Math.min(cost, cell(i - 2, j - 2) + EDIT_COST);
      }
      d[i * cols + j] = cost;
      rowMin = Math.min(rowMin, cost);
    }

    if (rowMin > budget) return null; // costs only grow from here
  }

  // Cheapest end point; on ties the shortest, so highlights don't over-reach.
  let length = 0;
  for (let j = 1; j <= width; j++) {
    if (cell(rest.length, j) < cell(rest.length, length)) length = j;
  }
  const cost = cell(rest.length, length);
  return cost <= budget ? { cost, length } : null;
}

function substitutionCost(a: string, b: string): number {
  if (a === b) return 0;
  return isAdjacentKey(a, b) ? ADJACENT_KEY_COST : EDIT_COST;
}

interface FoldedText {
  /** Lowercase, Latin diacritics removed: "São Paulo" → "sao paulo". */
  text: string;
  /** For each UTF-16 unit of `text`, where its source character starts / ends in the original. */
  start: number[];
  end: number[];
}

const DIACRITICS = /[̀-ͯ]/g;

/** Case- and accent-insensitive form, keeping a map back to the original for highlighting. */
function fold(original: string): FoldedText {
  let text = '';
  const start: number[] = [];
  const end: number[] = [];
  let offset = 0;

  for (const char of original) {
    const folded = char.normalize('NFD').replace(DIACRITICS, '').toLowerCase();
    // One entry per UTF-16 unit, even when folding changed the length.
    start.push(...Array<number>(folded.length).fill(offset));
    end.push(...Array<number>(folded.length).fill(offset + char.length));
    text += folded;
    offset += char.length;
  }

  return { text, start, end };
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/** Indexes (after the first) where a word starts: a letter or digit after anything else. */
function findWordStarts(text: string): Set<number> {
  const starts = new Set<number>();
  for (let i = 1; i < text.length; i++) {
    if (WORD_CHAR.test(text.charAt(i)) && !WORD_CHAR.test(text.charAt(i - 1))) starts.add(i);
  }
  return starts;
}
