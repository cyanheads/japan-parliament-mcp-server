/**
 * @fileoverview Thread-CPU growth check for scanners over source text: a span from 5k to 320k units,
 * checked size by size so a super-linear regression fails before the largest input is built.
 * @module tests/helpers/linear-time
 */
import { expect } from 'vitest';

const smallest = 5_000;
const largest = 320_000;

/** Thread CPU microseconds per call, least of `trials`, running `calls` calls per trial. */
export function cpuMicros(run: () => void, calls: number, trials = 3): number {
  let least = Number.POSITIVE_INFINITY;
  for (let trial = 0; trial < trials; trial += 1) {
    const start = process.threadCpuUsage();
    for (let call = 0; call < calls; call += 1) run();
    const used = process.threadCpuUsage(start);
    least = Math.min(least, (used.user + used.system) / calls);
  }
  return least;
}

/**
 * Asserts that the work `prepare(size)` returns grows linearly from 5k to 320k units. `prepare` builds
 * the input, checks its outcome, and returns the call to time. After warm-up calls at 5k, each doubled
 * size must finish under `microsPerUnit` CPU microseconds per unit before the next is built. The span's
 * growth compares one call at 320k with a batch of 5k calls timed just before it, so both run on the
 * same core; the least of three such pairs stays under 256 (64 when linear, 4096 when quadratic).
 */
export function expectLinearCost(prepare: (size: number) => () => void, microsPerUnit: number) {
  const base = prepare(smallest);
  cpuMicros(base, 8, 1);
  let run = base;
  for (let size = smallest; size <= largest; size *= 2) {
    if (size > smallest) run = prepare(size);
    const micros = cpuMicros(run, 1);
    expect(micros, `${size} units took ${micros} µs`).toBeLessThan(size * microsPerUnit);
  }
  const calls = largest / smallest;
  let growth = Number.POSITIVE_INFINITY;
  for (let trial = 0; trial < 3; trial += 1) {
    const small = cpuMicros(base, calls, 1);
    growth = Math.min(growth, cpuMicros(run, 1, 1) / small);
  }
  expect(growth, `growth from ${smallest} to ${largest} units`).toBeLessThan(256);
}
