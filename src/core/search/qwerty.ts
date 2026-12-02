/**
 * Physical neighbours on a QWERTY keyboard, used to discount "fat-finger" substitutions.
 *
 * Rows are staggered, so a key at (row r, index i) touches i±1 on its own row, i and i+1 on the
 * row above, and i-1 and i on the row below: `g` → f h t y v b.
 */
const ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

const ADJACENT_PAIRS = new Set<string>();

ROWS.forEach((row, r) => {
  for (let i = 0; i < row.length; i++) {
    const key = row.charAt(i);
    const neighbours = [
      row[i - 1],
      row[i + 1],
      ROWS[r - 1]?.[i],
      ROWS[r - 1]?.[i + 1],
      ROWS[r + 1]?.[i - 1],
      ROWS[r + 1]?.[i],
    ];
    for (const neighbour of neighbours) {
      if (neighbour) ADJACENT_PAIRS.add(key + neighbour);
    }
  }
});

/** True when `a` and `b` (lowercase, single characters) are neighbouring keys. */
export function isAdjacentKey(a: string, b: string): boolean {
  return ADJACENT_PAIRS.has(a + b);
}
