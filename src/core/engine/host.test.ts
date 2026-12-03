import { describe, expect, it } from 'vitest';
import type { Sort } from '../sort.js';
import type { Column, Row } from '../types.js';
import { createFilterHost, type FilterBatch } from './host.js';
import { SCAN_CHUNK } from './scan.js';

const columns: Column[] = [{ id: 'n', title: 'N', type: 'number' }];
const rows: Row[] = Array.from({ length: 2500 }, (_, index) => ({
  id: String(index),
  values: { n: index },
}));

function setup() {
  const batches: FilterBatch[] = [];
  let release: (() => void)[] = [];
  const host = createFilterHost(
    (batch) => batches.push(batch),
    () => new Promise((resolve) => release.push(resolve)),
  );
  /** Lets every paused scan take its next chunk. */
  const step = async () => {
    const waiting = release;
    release = [];
    for (const resume of waiting) resume();
    await Promise.resolve();
  };
  return { host, batches, step };
}

describe('createFilterHost', () => {
  it('streams one batch per chunk of rows scanned, with indices of the matches', async () => {
    const { host, batches, step } = setup();
    await host({ type: 'rows', columns, rows });
    const scan = host({
      type: 'filter',
      id: 1,
      filters: [{ columnId: 'n', operator: '~', value: '5' }],
      sort: null,
      groupBy: null,
    });

    expect(batches).toHaveLength(1); // the first chunk goes out before any pause
    await step();
    await step();
    await scan;

    expect(batches.map(({ scanned, done }) => [scanned, done])).toEqual([
      [SCAN_CHUNK, false],
      [2 * SCAN_CHUNK, false],
      [2500, true],
    ]);
    const indices = batches.flatMap((batch) => [...batch.indices]);
    expect(indices).toEqual(rows.map((_, index) => index).filter((n) => String(n).includes('5')));
  });

  it('streams matches in sort order', async () => {
    const { host, batches, step } = setup();
    await host({ type: 'rows', columns, rows });
    const scan = host({
      type: 'filter',
      id: 1,
      filters: [{ columnId: 'n', operator: '<', value: '1500' }],
      sort: { columnId: 'n', direction: 'desc' },
      groupBy: null,
    });
    await step();
    await step();
    await scan;

    const indices = batches.flatMap((batch) => [...batch.indices]);
    expect(indices).toEqual(
      rows
        .map((_, index) => index)
        .filter((n) => n < 1500)
        .reverse(),
    );
    // Matches arrive where the sorted scan meets them: 2499…1500 has none, 1499…500 all match.
    expect(batches.map((batch) => batch.indices.length)).toEqual([0, 1000, 500]);
  });

  it('groups rows by value, sorted within each group, empty group last', async () => {
    const { host, batches } = setup();
    const grouped: Column[] = [
      { id: 'g', title: 'G', type: 'text' },
      { id: 'n', title: 'N', type: 'number' },
    ];
    const data: Row[] = [
      ['b', 1],
      [null, 2],
      ['a', 3],
      ['b', 4],
      ['a', 5],
    ].map(([g, n], index) => ({ id: String(index), values: { g, n } }));
    await host({ type: 'rows', columns: grouped, rows: data });

    const order = async (sort: Sort | null) => {
      batches.length = 0;
      await host({ type: 'filter', id: 1, filters: [], sort, groupBy: 'g' });
      return batches.flatMap((batch) => [...batch.indices]);
    };
    expect(await order(null)).toEqual([2, 4, 0, 3, 1]);
    expect(await order({ columnId: 'n', direction: 'desc' })).toEqual([4, 2, 3, 0, 1]);
    // Sorting by the grouped column orders the groups.
    expect(await order({ columnId: 'g', direction: 'desc' })).toEqual([0, 3, 2, 4, 1]);
  });

  it('stops a scan once a newer request comes in', async () => {
    const { host, batches, step } = setup();
    await host({ type: 'rows', columns, rows });
    const first = host({ type: 'filter', id: 1, filters: [], sort: null, groupBy: null });
    const second = host({ type: 'filter', id: 2, filters: [], sort: null, groupBy: null });
    for (let i = 0; i < 3; i++) await step();
    await Promise.all([first, second]);

    expect(batches.filter((batch) => batch.id === 1)).toHaveLength(1);
    expect(batches.filter((batch) => batch.id === 2).at(-1)?.done).toBe(true);
  });

  it('answers an empty dataset with one final, empty batch', async () => {
    const { host, batches } = setup();
    await host({ type: 'filter', id: 1, filters: [], sort: null, groupBy: null });
    expect(batches).toEqual([
      { type: 'batch', id: 1, indices: new Uint32Array(0), scanned: 0, total: 0, done: true },
    ]);
  });
});
