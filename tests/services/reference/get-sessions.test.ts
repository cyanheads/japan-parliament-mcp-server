/**
 * @fileoverview Network lifecycle tests for the House of Representatives session table.
 * @module tests/services/reference/get-sessions.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const dayMs = 86_400_000;
const fetch = vi.fn<typeof globalThis.fetch>();
const sessions = [
  { session: 220, type: '常会', convened_on: '2026-01-23', ended_on: null, dissolved: false },
  {
    session: 219,
    type: '臨時会',
    convened_on: '2025-10-21',
    ended_on: '2025-11-01',
    dissolved: true,
  },
];
let getSessions: typeof import('@/services/reference/get-sessions.js').getSessions;

function sessionTable() {
  const headings = ['国会回次', '召集日', '会期終了日', '会期', '当初会期', '延長'];
  const rows = [
    ['第219回（臨時会）', '令和7年10月21日', '（令和7年11月1日 解散）', '12', '12', ''],
    ['第220回（常会）', '令和8年1月23日', '', '', '', ''],
  ];
  // ASCII HTML character references survive Shift_JIS decoding.
  const cell = (value: string, tag: 'th' | 'td') =>
    `<${tag}>${Array.from(value, (character) => `&#${character.codePointAt(0)};`).join('')}</${tag}>`;
  const header = `<tr>${headings.map((value) => cell(value, 'th')).join('')}</tr>`;
  const body = rows.map((row) => `<tr>${row.map((value) => cell(value, 'td')).join('')}</tr>`);
  return new Response(`<table><thead>${header}</thead><tbody>${body.join('')}</tbody></table>`);
}

function holdFetch() {
  const started = Promise.withResolvers<AbortSignal>();
  const response = Promise.withResolvers<Response>();
  fetch.mockImplementationOnce(async (_url, init) => {
    if (!init?.signal) throw new Error('Expected a signal from the session-table client');
    const signal = init.signal;
    const abort = () => response.reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    started.resolve(signal);
    try {
      return await response.promise;
    } finally {
      signal.removeEventListener('abort', abort);
    }
  });
  return { started: started.promise, complete: response.resolve };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  vi.resetModules();
  fetch.mockReset();
  vi.stubGlobal('fetch', fetch);
  ({ getSessions } = await import('@/services/reference/get-sessions.js'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('coalesces callers, isolates cancellation, and caches the complete table for 24 hours', async () => {
  const held = holdFetch();
  fetch.mockImplementation(async () => sessionTable());
  const controller = new AbortController();
  const cancelled = expect(getSessions(controller.signal)).rejects.toMatchObject({
    code: JsonRpcErrorCode.RequestCancelled,
  });
  const signal = new AbortController().signal;
  const survivor = getSessions(signal);
  const networkSignal = await held.started;
  expect(fetch).toHaveBeenCalledTimes(1);
  controller.abort();
  await cancelled;
  expect(networkSignal.aborted).toBe(false);
  held.complete(sessionTable());
  await expect(survivor).resolves.toEqual(sessions);
  await vi.advanceTimersByTimeAsync(dayMs - 1);
  await expect(getSessions(signal)).resolves.toEqual(sessions);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await expect(getSessions(signal)).resolves.toEqual(sessions);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('aborts the network when the last caller leaves and starts fresh for the next caller', async () => {
  const held = holdFetch();
  fetch.mockImplementation(async () => sessionTable());
  const controller = new AbortController();
  const cancelled = expect(getSessions(controller.signal)).rejects.toMatchObject({
    code: JsonRpcErrorCode.RequestCancelled,
  });
  const networkSignal = await held.started;
  controller.abort();
  await cancelled;
  expect(networkSignal.aborted).toBe(true);
  await expect(getSessions(new AbortController().signal)).resolves.toEqual(sessions);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('honors Retry-After once and lets the next caller recover after the retry fails', async () => {
  fetch.mockImplementationOnce(
    async () =>
      new Response(null, {
        status: 429,
        headers: { 'retry-after': '1' },
      }),
  );
  fetch.mockImplementationOnce(
    async () =>
      new Response(null, {
        status: 429,
        headers: { 'retry-after': '2' },
      }),
  );
  fetch.mockImplementation(async () => sessionTable());
  const signal = new AbortController().signal;
  const busy = expect(getSessions(signal)).rejects.toMatchObject({
    data: { reason: 'upstream_busy', retryAfter: 2 },
  });
  await vi.advanceTimersByTimeAsync(999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await busy;
  expect(fetch).toHaveBeenCalledTimes(2);
  await expect(getSessions(signal)).resolves.toEqual(sessions);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('stops after forbidden access and recovers on a new request', async () => {
  fetch.mockResolvedValueOnce(new Response('Access denied', { status: 403 }));
  fetch.mockImplementation(async () => sessionTable());
  const signal = new AbortController().signal;
  const denied = expect(getSessions(signal)).rejects.toMatchObject({
    data: { reason: 'upstream_access_denied', retryable: false },
  });
  await vi.advanceTimersByTimeAsync(25_000);
  await denied;
  expect(fetch).toHaveBeenCalledTimes(1);
  await expect(getSessions(signal)).resolves.toEqual(sessions);
  expect(fetch).toHaveBeenCalledTimes(2);
});
