/**
 * @fileoverview Self-tests for the growth check: each fails under exactly one weakening of it (growth
 * checked only at the last size, a baseline timed once, wall-clock timing).
 * @module tests/helpers/linear-time.test
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { expectLinearCost } from './linear-time.js';

/** Linear work: one pass over the bytes. */
function scan(bytes: Uint8Array): number {
  let total = 0;
  for (let index = 0; index < bytes.length; index += 1) total = (total + (bytes[index] ?? 0)) | 0;
  return total;
}

describe('expectLinearCost', { timeout: 0 }, () => {
  // Compile the scan before any timing, so interpreter-speed first calls cannot cross the bound.
  beforeAll(() => {
    const bytes = new Uint8Array(320_000).fill(1);
    for (let pass = 0; pass < 20; pass += 1) scan(bytes);
  });

  it('fails a quadratic before building the largest size', () => {
    let largestBuilt = 0;
    let sink = 0;
    // size² / 250 steps: under the per-size bound up to about 20k, far over it by 80k, and still
    // short enough at 320k to finish if the per-size check were skipped.
    const quadratic = (size: number) => {
      largestBuilt = Math.max(largestBuilt, size);
      return () => {
        for (let outer = 0; outer < size; outer += 1) {
          for (let inner = 0; inner < size / 250; inner += 1) sink = (sink + (outer ^ inner)) | 0;
        }
      };
    };
    expect(() => expectLinearCost(quadratic, 0.1)).toThrow();
    expect(largestBuilt).toBeLessThan(320_000);
    expect(sink).toBeTypeOf('number');
  });

  it('passes linear work that slows eightfold after the first baseline', () => {
    let repeats = 1;
    let prepared = 0;
    expectLinearCost((size) => {
      prepared += 1;
      if (prepared > 1) repeats = 8;
      const bytes = new Uint8Array(size).fill(1);
      return () => {
        for (let pass = 0; pass < repeats; pass += 1) scan(bytes);
      };
    }, 0.1);
  });

  it('passes linear work that also waits off-CPU in proportion to its input', () => {
    const cell = new Int32Array(new SharedArrayBuffer(4));
    expectLinearCost((size) => {
      const bytes = new Uint8Array(size).fill(1);
      return () => {
        scan(bytes);
        Atomics.wait(cell, 0, 0, (size * 0.2) / 1_000);
      };
    }, 0.1);
  });
});
