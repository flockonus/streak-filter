/**
 * `streak-filter/core` — the filter engine entry point.
 *
 * Contract (enforced by tsconfig.core.json and eslint.config.js):
 *  - No React, no CSS, no DOM APIs → runs on the main thread, in a Web Worker, or on a server.
 *  - Public data types must be structured-clone safe (plain objects, arrays, primitives;
 *    no functions or class instances) so filter state can be posted to a Worker as-is.
 *
 * Placeholder
 */
export const CORE_API_VERSION = 0;
