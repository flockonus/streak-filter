/**
 * Group layout for a view: which rows form each group, which groups are collapsed, and what one
 * page shows. Rows arrive already grouped (from the Worker); this only splits them into runs.
 */
import { cellKey } from './engine/order.js';
import type { CellValue, Column, Row } from './types.js';

/**
 * A group's identity: its value, by the engine's grouping rule (`cellKey`). It survives new
 * filters and sorts, so a collapsed group stays collapsed. `''` is the group of empty cells.
 */
export function groupId(column: Column, cell: CellValue | undefined): string {
  const key = cellKey(column, cell);
  return key === null ? '' : `${typeof key}:${String(key)}`;
}

export interface RowGroup {
  /** From {@link groupId}. */
  id: string;
  /** Unique among the groups (for React keys): `id`, suffixed if a value has more than one run. */
  key: string;
  /** The first row's cell, for the header. */
  value: CellValue | undefined;
  rows: Row[];
  collapsed: boolean;
  /** Rows shown before this group (a collapsed group shows none): where its header sits. */
  start: number;
}

export interface GroupedRows {
  groups: RowGroup[];
  /** Rows shown, i.e. outside collapsed groups: what pages are counted in. */
  shown: number;
}

/** Splits `rows` into runs of equal value in `column`, collapsing the groups in `collapsed`. */
export function groupRows(
  rows: readonly Row[],
  column: Column,
  collapsed: readonly string[] = [],
): GroupedRows {
  const folded = new Set(collapsed);
  const runs = new Map<string, number>();
  const groups: RowGroup[] = [];
  let shown = 0;
  let last: RowGroup | undefined;
  for (const row of rows) {
    const value = row.values[column.id];
    const id = groupId(column, value);
    if (last?.id !== id) {
      if (last && !last.collapsed) shown += last.rows.length;
      const run = runs.get(id) ?? 0;
      runs.set(id, run + 1);
      const key = run ? `${id}#${run}` : id;
      last = { id, key, value, rows: [], collapsed: folded.has(id), start: shown };
      groups.push(last);
    }
    last.rows.push(row);
  }
  if (last && !last.collapsed) shown += last.rows.length;
  return { groups, shown };
}

/** Part of a group on one page. */
export interface GroupSlice {
  group: RowGroup;
  /** The group's rows on this page; none when collapsed. */
  rows: Row[];
  /** The group started on an earlier page. */
  continued: boolean;
}

/**
 * What the page of shown rows `start`–`end` (exclusive) holds. A collapsed group's header goes
 * on the page holding its position; one at a page break opens the next page, and trailing ones
 * close the last page.
 */
export function groupsOnPage(
  { groups, shown }: GroupedRows,
  start: number,
  end: number,
): GroupSlice[] {
  const slices: GroupSlice[] = [];
  for (const group of groups) {
    if (group.collapsed) {
      const here = group.start >= start && (group.start < end || end === shown);
      if (here) slices.push({ group, rows: [], continued: false });
      continue;
    }
    const from = Math.max(start - group.start, 0);
    const to = Math.min(end - group.start, group.rows.length);
    if (from < to) slices.push({ group, rows: group.rows.slice(from, to), continued: from > 0 });
  }
  return slices;
}
