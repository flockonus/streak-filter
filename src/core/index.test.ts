import { describe, expect, it } from 'vitest';
import { CORE_API_VERSION } from './index.js';

describe('core', () => {
  it('runs without a DOM (Worker-compatible environment)', () => {
    expect('document' in globalThis).toBe(false);
    expect(CORE_API_VERSION).toBe(0);
  });
});
