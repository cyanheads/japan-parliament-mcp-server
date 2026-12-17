/**
 * @fileoverview Paced, cancelable National Diet Library speech and meeting retrieval.
 * @module services/ndl/ndl-client
 */

import {
  McpError,
  rateLimited,
  requestCancelled,
  validationError,
} from '@cyanheads/mcp-ts-core/errors';
import { createPacer } from '@cyanheads/mcp-ts-core/utils';
import {
  decodeNdlResponse,
  invalidResponse,
  sourceTimeout,
  sourceUnavailable,
} from './ndl-diagnostics.js';
import {
  type NdlMeeting,
  type NdlSpeechHit,
  type NdlSpeechPage,
  ndlMeetingPage,
  ndlSpeechPage,
} from './ndl-schema.js';

const API_URL = 'https://kokkai.ndl.go.jp/api/';
const MAX_QUERY_BYTES = 2_000;
const COMPLETION_GAP_MS = 3_000;
const QUEUE_BUDGET_MS = 30_000;
const OPERATION_BUDGET_MS = 45_000;
const ATTEMPT_BUDGET_MS = 10_000;
const CACHE_BYTES = 32 * 1024 * 1024;
const HOUR_MS = 3_600_000;

const pacer = createPacer({
  name: 'ndl',
  maxConcurrent: 1,
  maxQueueDepth: 7,
  cooldown: { baseMs: 10_000, maxMs: 60_000 },
});
let lastCompletion = -Infinity;
let waiting = 0;
const shutdown = new AbortController();

type SourceData =
  { endpoint: 'speech'; value: NdlSpeechPage } | { endpoint: 'meeting'; value: NdlMeeting | null };
type CacheEntry = { data: SourceData; sizeBytes: number; expiresAt: number };
type Subscriber = (outcome: { data: SourceData } | { error: unknown }) => void;
type Pending = { controller: AbortController; subscribers: Set<Subscriber> };
const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Pending>();
let cacheBytes = 0;

const speechKeys = new Set([
  'any',
  'nameOfHouse',
  'nameOfMeeting',
  'from',
  'until',
  'sessionFrom',
  'sessionTo',
  'issueFrom',
  'issueTo',
  'closing',
  'startRecord',
  'maximumRecords',
  'speaker',
  'speakerGroup',
  'speakerPosition',
  'speakerRole',
  'issueID',
  'searchRange',
  'speechNumber',
  'recordPacking',
]);

function queryUrl(endpoint: SourceData['endpoint'], params: URLSearchParams): URL {
  const url = new URL(endpoint, API_URL);
  for (const [key, value] of params) {
    if (
      (endpoint === 'speech' && speechKeys.has(key)) ||
      (endpoint === 'meeting' && key === 'issueID')
    ) {
      url.searchParams.set(key, value);
    }
  }
  url.searchParams.set('recordPacking', 'json');
  if (endpoint === 'meeting') url.searchParams.set('maximumRecords', '1');
  url.searchParams.sort();
  const encodedBytes = url.search.length - 1; // URLSearchParams emits ASCII form encoding.
  if (encodedBytes > MAX_QUERY_BYTES) {
    throw validationError('The encoded NDL query exceeds 2,000 bytes.', {
      reason: 'encoded_query_too_long',
      retryable: false,
      encoded_bytes: encodedBytes,
      max_bytes: MAX_QUERY_BYTES,
    });
  }
  return url;
}

/** NDL labels the joint sittings it selects for 両院協議会 as 両院. */
const houseLabels = new Map([['両院協議会', '両院']]);

/** Whether the row lies inside the query's own filters, so one NDL dropped cannot pass as a match. */
function answersQuery(row: NdlSpeechHit, query: URLSearchParams): boolean {
  const issueId = query.get('issueID');
  const speechNumber = query.get('speechNumber');
  const house = query.get('nameOfHouse');
  const from = query.get('from');
  const until = query.get('until');
  // One endpoint alone selects that exact session.
  const firstSession = query.get('sessionFrom') ?? query.get('sessionTo');
  const lastSession = query.get('sessionTo') ?? firstSession;
  return (
    (issueId === null || row.issueID === issueId) &&
    (speechNumber === null || row.speechOrder === Number(speechNumber)) &&
    (house === null || row.nameOfHouse === (houseLabels.get(house) ?? house)) &&
    (firstSession === null || row.session >= Number(firstSession)) &&
    (lastSession === null || row.session <= Number(lastSession)) &&
    (!row.date || ((from === null || row.date >= from) && (until === null || row.date <= until)))
  );
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function readResponse(url: URL, operation: AbortSignal) {
  const attempt = new AbortController();
  const expire = setTimeout(() => attempt.abort(sourceTimeout()), ATTEMPT_BUDGET_MS);
  const signal = AbortSignal.any([operation, attempt.signal]);
  try {
    const response = await fetch(url, { signal, redirect: 'manual' });
    if (response.status === 403) {
      attempt.abort();
      return { response, bytes: new ArrayBuffer(0) };
    }
    const bytes = await response.arrayBuffer();
    return { response, bytes };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof Error) {
      throw sourceUnavailable();
    }
    throw error;
  } finally {
    clearTimeout(expire);
    lastCompletion = performance.now();
  }
}

async function runAttempt(endpoint: SourceData['endpoint'], url: URL, signal: AbortSignal) {
  const queuedAt = performance.now();
  let dispatched = false;
  waiting++;
  try {
    return await pacer.run(
      async (activeSignal) => {
        dispatched = true;
        waiting--;
        const now = performance.now();
        const gap = lastCompletion + COMPLETION_GAP_MS - now;
        if (gap > 0) {
          if (now - queuedAt + gap > QUEUE_BUDGET_MS) {
            throw rateLimited('The NDL request ran out of time waiting for a network slot.', {
              reason: 'pacer_shed',
              shedKind: 'wait_projected',
              queueDepth: waiting,
              retryAfter: Math.max(1, Math.ceil((gap + waiting * COMPLETION_GAP_MS) / 1000)),
            });
          }
          await pause(Math.ceil(gap), activeSignal);
        }
        activeSignal.throwIfAborted();
        const { response, bytes } = await readResponse(url, activeSignal);
        activeSignal.throwIfAborted();
        let body: string;
        try {
          body = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
          throw invalidResponse({ status: response.status });
        }
        const payload = decodeNdlResponse(body, url, response, MAX_QUERY_BYTES);
        if (endpoint === 'speech') {
          const page = ndlSpeechPage.safeParse(payload);
          if (!page.success) throw invalidResponse();
          const requestedStart = Number(url.searchParams.get('startRecord') ?? 1);
          const requestedLimit = Number(url.searchParams.get('maximumRecords') ?? 30);
          if (
            page.data.numberOfReturn > requestedLimit ||
            (page.data.numberOfReturn > 0 && page.data.startRecord !== requestedStart)
          ) {
            throw invalidResponse();
          }
          if (!page.data.speechRecord.every((row) => answersQuery(row, url.searchParams))) {
            throw invalidResponse();
          }
          return {
            data: { endpoint, value: page.data } satisfies SourceData,
            sizeBytes: bytes.byteLength,
          };
        }
        const page = ndlMeetingPage.safeParse(payload);
        if (!page.success) throw invalidResponse();
        const meeting = page.data.meetingRecord[0] ?? null;
        if (meeting && meeting.issueID !== url.searchParams.get('issueID')) {
          throw invalidResponse();
        }
        return {
          data: { endpoint, value: meeting } satisfies SourceData,
          sizeBytes: bytes.byteLength,
        };
      },
      { signal, maxWaitMs: QUEUE_BUDGET_MS },
    );
  } finally {
    if (!dispatched) waiting--;
  }
}

async function fetchSource(
  endpoint: SourceData['endpoint'],
  url: URL,
  controller: AbortController,
) {
  const deadline = performance.now() + OPERATION_BUDGET_MS;
  const expire = setTimeout(() => controller.abort(sourceTimeout()), OPERATION_BUDGET_MS);
  const signal = AbortSignal.any([controller.signal, shutdown.signal]);
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await runAttempt(endpoint, url, signal);
        signal.throwIfAborted();
        if (performance.now() >= deadline) throw sourceTimeout();
        return result;
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof McpError)) throw error;
        const reason = error.data?.reason;
        const busy = reason === 'upstream_busy';
        const cooldownMs = busy ? pacer.cooldown.remainingMs : 0;
        const retryDelayMs = busy ? 0 : 1_000;
        const completionGapMs = Math.max(0, lastCompletion + COMPLETION_GAP_MS - performance.now());
        const earliestRetryMs = Math.max(retryDelayMs, cooldownMs, completionGapMs);
        if (
          attempt === 0 &&
          (busy || reason === 'upstream_timeout' || reason === 'upstream_unavailable') &&
          cooldownMs <= QUEUE_BUDGET_MS &&
          performance.now() + earliestRetryMs < deadline
        ) {
          if (retryDelayMs) await pause(retryDelayMs, signal);
          continue;
        }
        if (busy) {
          throw rateLimited(error.message, {
            ...error.data,
            retryAfter: Math.max(1, Math.ceil(cooldownMs / 1000)),
          });
        }
        throw error;
      }
    }
  } finally {
    clearTimeout(expire);
  }
}

function removeCache(key: string, entry: CacheEntry) {
  cache.delete(key);
  cacheBytes -= entry.sizeBytes;
}

function store(key: string, data: SourceData, sizeBytes: number) {
  if (sizeBytes > CACHE_BYTES) return;
  const now = performance.now();
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) removeCache(key, entry);
  }
  for (const [key, entry] of cache) {
    if (cacheBytes + sizeBytes <= CACHE_BYTES) break;
    removeCache(key, entry);
  }
  const ttlMs = data.endpoint === 'meeting' && data.value !== null ? 24 * HOUR_MS : HOUR_MS;
  cache.set(key, { data, sizeBytes, expiresAt: now + ttlMs });
  cacheBytes += sizeBytes;
}

function complete(key: string, operation: Pending, outcome: Parameters<Subscriber>[0]) {
  if (pending.get(key) !== operation) return;
  pending.delete(key);
  for (const subscriber of operation.subscribers) subscriber(outcome);
  operation.subscribers.clear();
}

function getSource(endpoint: SourceData['endpoint'], url: URL, signal: AbortSignal) {
  if (signal.aborted || shutdown.signal.aborted) throw requestCancelled('NDL request canceled.');
  const key = url.pathname + url.search;
  const cached = cache.get(key);
  if (cached) {
    if (cached.expiresAt > performance.now()) {
      cache.delete(key);
      cache.set(key, cached);
      return Promise.resolve(cached.data);
    }
    removeCache(key, cached);
  }

  let operation = pending.get(key);
  if (!operation) {
    const created: Pending = { controller: new AbortController(), subscribers: new Set() };
    operation = created;
    pending.set(key, created);
    fetchSource(endpoint, url, created.controller).then(
      ({ data, sizeBytes }) => {
        if (pending.get(key) === created) store(key, data, sizeBytes);
        complete(key, created, { data });
      },
      (error: unknown) => complete(key, created, { error }),
    );
  }
  const shared = operation;
  return new Promise<SourceData>((resolve, reject) => {
    const subscriber: Subscriber = (outcome) => {
      signal.removeEventListener('abort', abort);
      if ('data' in outcome) resolve(outcome.data);
      else reject(outcome.error);
    };
    function abort() {
      shared.subscribers.delete(subscriber);
      const error = requestCancelled('NDL request canceled.');
      if (shared.subscribers.size === 0) {
        pending.delete(key);
        shared.controller.abort(error);
      }
      reject(error);
    }
    shared.subscribers.add(subscriber);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

/** Retrieve an NDL speech page in source order. Share in-flight requests for identical queries. */
export async function searchSpeeches(
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<NdlSpeechPage> {
  const result = await getSource('speech', queryUrl('speech', params), signal);
  if (result.endpoint !== 'speech') throw invalidResponse();
  return result.value;
}

/** Retrieve a complete sitting by issue ID for local paging, or null on an exact miss. */
export async function getMeeting(issueId: string, signal: AbortSignal): Promise<NdlMeeting | null> {
  if (!/^[A-Za-z0-9]{21}$/.test(issueId)) {
    throw validationError('issue_id must contain 21 ASCII letters or digits.', {
      reason: 'invalid_identifier',
      retryable: false,
    });
  }
  const result = await getSource(
    'meeting',
    queryUrl('meeting', new URLSearchParams({ issueID: issueId })),
    signal,
  );
  if (result.endpoint !== 'meeting') throw invalidResponse();
  return result.value;
}

/** Cancel queued and active network operations when the server shuts down. */
export function disposeNdlClient(): void {
  shutdown.abort(requestCancelled('NDL client shut down.'));
  pacer.dispose();
  cache.clear();
  cacheBytes = 0;
}
