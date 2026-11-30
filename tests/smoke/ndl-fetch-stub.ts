/**
 * @fileoverview Preloaded into a stdio server under test (`bun --preload`). Answers every request
 * with an empty NDL search page so a tools/call completes without the network.
 * @module tests/smoke/ndl-fetch-stub
 */

Object.assign(globalThis, {
  fetch: async () =>
    Response.json({
      numberOfRecords: 0,
      numberOfReturn: 0,
      startRecord: 1,
      nextRecordPosition: null,
    }),
});
