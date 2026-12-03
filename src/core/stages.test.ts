import { describe, expect, it } from 'vitest';
import { countOptions } from './stages.js';
import type { DropdownColumn, Row } from './types.js';

const status: DropdownColumn = {
  id: 'status',
  title: 'Status',
  type: 'dropdown',
  set: { name: 'stages', options: ['Lead', 'Won', 'Lost'] },
};

const rows = (...values: (string | null)[]): Row[] =>
  values.map((value, index) => ({ id: String(index), values: { status: value } }));

describe('countOptions', () => {
  it("counts rows per option, in the set's order", () => {
    expect(countOptions(rows('Won', 'Lead', 'Won', 'Won'), status)).toEqual([1, 3, 0]);
  });

  it("leaves out empty cells and values that aren't in the set", () => {
    expect(countOptions(rows(null, 'won', 'Other', 'Lost'), status)).toEqual([0, 0, 1]);
    expect(countOptions([{ id: 'x', values: {} }], status)).toEqual([0, 0, 0]);
  });
});
