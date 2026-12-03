import type { CSSProperties } from 'react';
import type { DropdownSet } from '../core/index.js';

/**
 * An option's colour, as the `--_tone` custom property its pill or step is drawn from; none when
 * the set has no colour for it (CSS falls back to a neutral tone).
 */
export function toneStyle(set: DropdownSet, option: string | null): CSSProperties | undefined {
  const color = option === null ? undefined : set.colors?.[option];
  return color === undefined ? undefined : ({ '--_tone': color } as CSSProperties);
}
