/** @fileoverview Network boundary tests for the paced National Diet Library client.
 * @module tests/services/ndl/ndl-client.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const issueId = '121905254X00120251021';
const missingId = '122005254X00120260123';
const hourMs = 3_600_000;
const emptyPage = {
  numberOfRecords: 0,
  numberOfReturn: 0,
  startRecord: 1,
  nextRecordPosition: null,
};
const fetch = vi.fn<typeof globalThis.fetch>();
let ndl: typeof import('@/services/ndl/ndl-client.js');

function search(filters: Record<string, string>, signal = new AbortController().signal) {
  return ndl.searchSpeeches(new URLSearchParams(filters), signal);
}

function json(value: unknown = emptyPage) {
  return Response.json(value);
}

function delayedBody(signal: AbortSignal) {
  const { readable, writable } = new TransformStream<Uint8Array>();
  const writer = writable.getWriter();
  signal.addEventListener(
    'abort',
    () => {
      void writer.abort(signal.reason).catch(() => {});
    },
    { once: true },
  );
  return {
    response: new Response(readable),
    async finish(value: unknown = emptyPage) {
      await writer.write(new TextEncoder().encode(JSON.stringify(value)));
      await writer.close();
    },
  };
}

function holdBody() {
  const { promise, resolve } = Promise.withResolvers<ReturnType<typeof delayedBody>>();
  fetch.mockImplementationOnce(async (_url, init) => {
    if (!init?.signal) throw new Error('Expected a signal from the NDL client');
    const body = delayedBody(init.signal);
    resolve(body);
    return body.response;
  });
  return promise;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  vi.resetModules();
  fetch.mockReset();
  vi.stubGlobal('fetch', fetch);
  ndl = await import('@/services/ndl/ndl-client.js');
});

afterEach(() => {
  ndl.disposeNdlClient();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('dispatches FIFO and measures the gap from the end of the response body', async () => {
  const held = holdBody();
  fetch.mockImplementation(async () => json());
  const first = search({ any: 'first' });
  const second = search({ any: 'second' });
  const third = search({ any: 'third' });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(fetch).toHaveBeenCalledTimes(1);
  await (await held).finish();
  await expect(first).resolves.toMatchObject({ speechRecord: [] });
  await vi.advanceTimersByTimeAsync(2_999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await expect(second).resolves.toMatchObject({ speechRecord: [] });
  expect(fetch.mock.calls[1]?.[0]).toEqual(
    expect.objectContaining({ search: '?any=second&recordPacking=json' }),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  await expect(third).resolves.toMatchObject({ speechRecord: [] });
  expect(fetch.mock.calls[2]?.[0]).toEqual(
    expect.objectContaining({ search: '?any=third&recordPacking=json' }),
  );
});

it('coalesces canonical parameter orders and caches empty speech pages for one hour', async () => {
  const held = holdBody();
  fetch.mockImplementation(async () => json());
  const first = search({ any: '予算', startRecord: '1' });
  const duplicate = search({ startRecord: '1', any: '予算' });
  await (await held).finish();
  await expect(first).resolves.toMatchObject({ speechRecord: [] });
  await expect(duplicate).resolves.toMatchObject({ speechRecord: [] });
  await vi.advanceTimersByTimeAsync(hourMs - 1);
  await expect(search({ any: '予算', startRecord: '1' })).resolves.toMatchObject({
    speechRecord: [],
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await expect(search({ any: '予算', startRecord: '1' })).resolves.toMatchObject({
    speechRecord: [],
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('caches exact meeting hits for a day and misses for an hour', async () => {
  const meeting = {
    issueID: issueId,
    imageKind: '会議録',
    session: 219,
    nameOfHouse: '衆議院',
    issue: '第1号',
    meetingURL: 'https://kokkai.ndl.go.jp/',
    speechRecord: [
      { speechID: `${issueId}_000`, speechOrder: 0, speechURL: 'https://kokkai.ndl.go.jp/' },
      {
        speechID: `${issueId}_001`,
        speechOrder: 1,
        speechURL: 'https://kokkai.ndl.go.jp/',
        speech: '予算',
      },
    ],
  };
  fetch.mockImplementation(async () =>
    json({
      ...emptyPage,
      numberOfRecords: 1,
      numberOfReturn: 1,
      meetingRecord: [meeting],
    }),
  );
  fetch.mockImplementationOnce(async () => json());
  const signal = new AbortController().signal;
  await expect(ndl.getMeeting(missingId, signal)).resolves.toBeNull();
  const found = ndl.getMeeting(issueId, signal);
  await vi.advanceTimersByTimeAsync(3_000);
  await expect(found).resolves.toEqual(meeting);
  await vi.advanceTimersByTimeAsync(hourMs - 3_001);
  await expect(ndl.getMeeting(missingId, signal)).resolves.toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  fetch.mockImplementationOnce(async () => json());
  await expect(ndl.getMeeting(missingId, signal)).resolves.toBeNull();
  await vi.advanceTimersByTimeAsync(23 * hourMs + 2_999);
  await expect(ndl.getMeeting(issueId, signal)).resolves.toEqual(meeting);
  expect(fetch).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1);
  await expect(ndl.getMeeting(issueId, signal)).resolves.toEqual(meeting);
  expect(fetch).toHaveBeenCalledTimes(4);
});

it('cancels subscribers independently and aborts the read only when the last leaves', async () => {
  const held = holdBody();
  fetch.mockImplementation(async () => json());
  const first = new AbortController();
  const last = new AbortController();
  const firstResult = expect(search({ any: 'shared' }, first.signal)).rejects.toMatchObject({
    code: JsonRpcErrorCode.RequestCancelled,
  });
  const lastResult = expect(search({ any: 'shared' }, last.signal)).rejects.toMatchObject({
    code: JsonRpcErrorCode.RequestCancelled,
  });
  await held;
  const networkSignal = fetch.mock.calls[0]?.[1]?.signal;
  first.abort();
  await firstResult;
  expect(networkSignal?.aborted).toBe(false);
  last.abort();
  await lastResult;
  expect(networkSignal?.aborted).toBe(true);
  const replacement = search({ any: 'shared' });
  await vi.advanceTimersByTimeAsync(3_000);
  await expect(replacement).resolves.toMatchObject({ speechRecord: [] });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('sheds the eighth queued waiter with retry metadata', async () => {
  const held = holdBody();
  fetch.mockImplementation(async () => json());
  const active = search({ any: 'active' });
  await held;
  const queued = Array.from({ length: 7 }, (_, index) => search({ any: String(index) }));
  await expect(search({ any: 'overflow' })).rejects.toMatchObject({
    data: {
      reason: 'pacer_shed',
      shedKind: 'queue_full',
      queueDepth: 7,
      retryAfter: expect.any(Number),
    },
  });
  await (await held).finish();
  await active;
  await vi.advanceTimersByTimeAsync(21_000);
  expect(await Promise.all(queued)).toHaveLength(7);
  expect(fetch).toHaveBeenCalledTimes(8);
});

it('shares the busy cooldown across waiting callers and the retry', async () => {
  fetch.mockResolvedValueOnce(
    new Response(null, { status: 429, headers: { 'retry-after': '12' } }),
  );
  fetch.mockImplementation(async () => json());
  const busy = search({ any: 'busy' });
  const queued = search({ any: 'queued' });
  await vi.advanceTimersByTimeAsync(11_999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await expect(queued).resolves.toMatchObject({ speechRecord: [] });
  expect(fetch.mock.calls[1]?.[0]).toEqual(
    expect.objectContaining({ search: '?any=queued&recordPacking=json' }),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  await expect(busy).resolves.toMatchObject({ speechRecord: [] });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('makes at most two attempts for a transient HTTP failure', async () => {
  fetch.mockImplementation(async () => new Response(null, { status: 503 }));
  const rejected = expect(search({ any: 'unavailable' })).rejects.toMatchObject({
    data: { reason: 'upstream_unavailable', status: 503 },
  });
  await vi.advanceTimersByTimeAsync(2_999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await rejected;
  await vi.advanceTimersByTimeAsync(45_000);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('reports and retains the doubled cooldown after repeated NDL busy diagnostics', async () => {
  const busyResponse = () => json({ message: '(19001) private upstream prose' });
  fetch.mockImplementationOnce(async () => busyResponse());
  fetch.mockImplementationOnce(async () => busyResponse());
  fetch.mockImplementation(async () => json());
  const busy = expect(search({ any: 'busy' })).rejects.toMatchObject({
    message: 'The National Diet Library is busy.',
    data: { reason: 'upstream_busy', upstreamCode: 19001, retryAfter: 20 },
  });
  await vi.advanceTimersByTimeAsync(9_999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await busy;
  expect(fetch).toHaveBeenCalledTimes(2);
  const next = search({ any: 'next' });
  await vi.advanceTimersByTimeAsync(19_999);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await expect(next).resolves.toMatchObject({ speechRecord: [] });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('shares a 45-second deadline across a slow busy response, cooldown, and retry body', async () => {
  fetch.mockImplementationOnce(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 9_000));
    return new Response(null, { status: 429, headers: { 'retry-after': '29' } });
  });
  const held = holdBody();
  const rejected = expect(search({ any: 'slow' })).rejects.toMatchObject({
    data: { reason: 'upstream_timeout' },
  });
  await vi.advanceTimersByTimeAsync(37_999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await held;
  const retrySignal = fetch.mock.calls[1]?.[1]?.signal;
  await vi.advanceTimersByTimeAsync(6_999);
  expect(retrySignal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await rejected;
  expect(retrySignal?.aborted).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('stops at a 403 without starting a body read or retrying', async () => {
  const response = new Response('upstream private prose', { status: 403 });
  const read = vi.spyOn(response, 'arrayBuffer');
  fetch.mockResolvedValue(response);
  await expect(search({ any: 'blocked' })).rejects.toMatchObject({
    data: { reason: 'upstream_access_denied', status: 403, retryable: false },
  });
  await vi.advanceTimersByTimeAsync(45_000);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(read).not.toHaveBeenCalled();
});

it('classifies a stale start position from XML instead of the HTTP status', async () => {
  const body =
    '<?xml version="1.0"?><data><diagnostics><diagnostic><message>(19011) upstream prose</message><details>(1)(19004) private offset details</details></diagnostic></diagnostics></data>';
  fetch.mockResolvedValue(new Response(body, { status: 500 }));
  await expect(search({ any: '予算', startRecord: '101' })).rejects.toMatchObject({
    message: 'start 101 is past the last matching record.',
    data: { reason: 'stale_start', upstreamCode: 19004, status: 500, retryable: false },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('classifies a rejected issue ID from indexed JSON diagnostic details', async () => {
  fetch.mockResolvedValue(
    Response.json(
      {
        message: '(19011) upstream prose',
        details: ['(1)(19036) private identifier details'],
      },
      { status: 400 },
    ),
  );
  await expect(ndl.getMeeting(issueId, new AbortController().signal)).rejects.toMatchObject({
    message: 'NDL rejected the issueID filter.',
    data: { reason: 'invalid_identifier', upstreamCode: 19036, retryable: false },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('rejects locally malformed issue IDs before fetching', async () => {
  await expect(ndl.getMeeting('bogus', new AbortController().signal)).rejects.toMatchObject({
    data: { reason: 'invalid_identifier', retryable: false },
  });
  expect(fetch).not.toHaveBeenCalled();
});

it('rejects malformed success envelopes without caching them', async () => {
  fetch.mockResolvedValueOnce(json({ ...emptyPage, numberOfRecords: 2, numberOfReturn: 1 }));
  fetch.mockResolvedValueOnce(json());
  await expect(search({ any: 'malformed' })).rejects.toMatchObject({
    data: { reason: 'upstream_response_invalid', retryable: false },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  const repaired = search({ any: 'malformed' });
  await vi.advanceTimersByTimeAsync(3_000);
  await expect(repaired).resolves.toMatchObject({ speechRecord: [] });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([
  {
    label: 'omitted speechRecord at start 1',
    payload: { ...emptyPage, numberOfRecords: 5 },
    filters: { any: 'positive-empty-omitted' },
  },
  {
    label: 'empty speechRecord array at start 1',
    payload: { ...emptyPage, numberOfRecords: 5, speechRecord: [] },
    filters: { any: 'positive-empty-array' },
  },
  {
    label: 'omitted speechRecord at start 2',
    payload: { ...emptyPage, numberOfRecords: 5, startRecord: 2 },
    filters: { any: 'positive-empty-start2', startRecord: '2' },
  },
])(
  'rejects a positive-total empty speech page ($label) without caching it',
  async ({ payload, filters }) => {
    fetch.mockResolvedValueOnce(json(payload));
    fetch.mockResolvedValueOnce(json());
    await expect(search(filters)).rejects.toMatchObject({
      data: { reason: 'upstream_response_invalid', retryable: false },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const repaired = search(filters);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(repaired).resolves.toMatchObject({
      numberOfRecords: 0,
      numberOfReturn: 0,
      speechRecord: [],
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  },
);

it('parses and caches a zero-hit speech page with an explicit empty speechRecord array', async () => {
  fetch.mockResolvedValueOnce(json({ ...emptyPage, speechRecord: [] }));
  await expect(search({ any: 'explicit-empty-array' })).resolves.toMatchObject({
    numberOfRecords: 0,
    numberOfReturn: 0,
    nextRecordPosition: null,
    speechRecord: [],
  });
  await expect(search({ any: 'explicit-empty-array' })).resolves.toMatchObject({
    numberOfRecords: 0,
    speechRecord: [],
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

function speechRow(speechOrder: number) {
  return {
    issueID: issueId,
    imageKind: '会議録',
    session: 219,
    nameOfHouse: '衆議院',
    issue: '第1号',
    meetingURL: 'https://kokkai.ndl.go.jp/',
    speechID: `${issueId}_${String(speechOrder).padStart(3, '0')}`,
    speechOrder,
    speechURL: 'https://kokkai.ndl.go.jp/',
  };
}

it.each([
  {
    mismatch: 'starts at a different record than requested',
    filters: { any: '予算', startRecord: '2', maximumRecords: '2' },
  },
  {
    mismatch: 'returns more rows than requested',
    filters: { any: '予算', startRecord: '1', maximumRecords: '1' },
  },
])('rejects a nonempty page that $mismatch', async ({ filters }) => {
  fetch.mockResolvedValue(
    json({
      ...emptyPage,
      numberOfRecords: 2,
      numberOfReturn: 2,
      speechRecord: [speechRow(1), speechRow(2)],
    }),
  );
  await expect(search(filters)).rejects.toMatchObject({
    data: { reason: 'upstream_response_invalid', retryable: false },
  });
});

function speechPage(...rows: Partial<ReturnType<typeof speechRow> & { date: string | null }>[]) {
  return {
    ...emptyPage,
    numberOfRecords: rows.length,
    numberOfReturn: rows.length,
    speechRecord: rows.map((row, index) => ({ ...speechRow(index + 1), ...row })),
  };
}

const may = { from: '2025-05-01', until: '2025-05-31' };
it.each([
  {
    selected: 'a session range',
    filters: { sessionFrom: '217', sessionTo: '219' },
    inside: [{ session: 217 }, { session: 218 }, { session: 219 }],
    outside: [{ session: 216 }, { session: 220 }],
  },
  {
    selected: 'a first session alone',
    filters: { sessionFrom: '217' },
    inside: [{ session: 217 }],
    outside: [{ session: 216 }, { session: 218 }],
  },
  {
    selected: 'a last session alone',
    filters: { sessionTo: '217' },
    inside: [{ session: 217 }],
    outside: [{ session: 216 }, { session: 218 }],
  },
  {
    selected: 'a date range',
    filters: may,
    inside: [{ date: '2025-05-01' }, { date: '2025-05-31' }, { date: null }, {}],
    outside: [{ date: '2025-04-30' }, { date: '2025-06-01' }],
  },
  {
    selected: 'a first date alone',
    filters: { from: may.from },
    inside: [{ date: '2025-05-01' }, { date: '2026-12-11' }, { date: null }],
    outside: [{ date: '2025-04-30' }],
  },
  {
    selected: 'a last date alone',
    filters: { until: may.until },
    inside: [{ date: '2025-05-31' }, { date: '1947-05-20' }, { date: null }],
    outside: [{ date: '2025-06-01' }],
  },
  {
    selected: 'the House of Representatives',
    filters: { nameOfHouse: '衆議院' },
    inside: [{ nameOfHouse: '衆議院' }],
    outside: [{ nameOfHouse: '参議院' }, { nameOfHouse: '両院' }],
  },
  {
    selected: 'joint sittings',
    filters: { nameOfHouse: '両院協議会' },
    inside: [{ nameOfHouse: '両院' }],
    outside: [{ nameOfHouse: '衆議院' }, { nameOfHouse: '参議院' }],
  },
  {
    selected: 'no session, date or house',
    filters: {},
    inside: [
      { session: 1, date: '1947-05-20', nameOfHouse: '両院' },
      { session: 222, date: null, nameOfHouse: '参議院' },
    ],
    outside: [],
  },
])('checks every row of a page against $selected', async ({ filters, inside, outside }) => {
  fetch.mockResolvedValueOnce(json(speechPage(...inside)));
  await expect(search({ any: '範囲内', ...filters })).resolves.toMatchObject({
    numberOfReturn: inside.length,
  });
  for (const [index, row] of outside.entries()) {
    const query = { any: `範囲外${index}`, ...filters };
    fetch.mockResolvedValueOnce(json(speechPage(...inside, row)));
    const refused = search(query).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await refused, JSON.stringify(row)).toMatchObject({
      data: { reason: 'upstream_response_invalid', retryable: false },
    });
    // The refused page was not cached, so the same query reaches NDL again.
    fetch.mockResolvedValueOnce(json(speechPage(...inside)));
    const repaired = search(query);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(repaired).resolves.toMatchObject({ numberOfReturn: inside.length });
  }
  expect(fetch).toHaveBeenCalledTimes(1 + outside.length * 2);
});

it('serves a page over the UTF-8 cache budget and fetches it again on the next call', async () => {
  const speech = '予算'.repeat(6 * 1024 * 1024);
  fetch.mockImplementationOnce(async () =>
    json({
      ...emptyPage,
      numberOfRecords: 1,
      numberOfReturn: 1,
      speechRecord: [{ ...speechRow(1), speech }],
    }),
  );
  fetch.mockImplementationOnce(async () => json());
  const filters = { any: '予算' };
  const first = await search(filters);
  expect(first.speechRecord[0]?.speech).toBe(speech);
  const refreshed = search(filters);
  await vi.advanceTimersByTimeAsync(3_000);
  await expect(refreshed).resolves.toMatchObject({ speechRecord: [] });
  await expect(search(filters)).resolves.toMatchObject({ speechRecord: [] });
  expect(fetch).toHaveBeenCalledTimes(2);
});
