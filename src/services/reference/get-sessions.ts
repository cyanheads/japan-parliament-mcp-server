/**
 * @fileoverview Fetch and cache the official Diet session table independently of NDL.
 * @module services/reference/get-sessions
 */

import {
  rateLimited,
  requestCancelled,
  serviceUnavailable,
  timeout,
} from '@cyanheads/mcp-ts-core/errors';
import { withRetry } from '@cyanheads/mcp-ts-core/utils';

import { type DietSession, parseSessionTable } from './session-table.js';

const SESSION_TABLE_URL =
  'https://www.shugiin.go.jp/internet/itdb_annai.nsf/html/statics/shiryo/kaiki.htm';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEADLINE_MS = 25_000;
const ATTEMPT_MS = 10_000;
const TRANSIENT_STATUSES = new Set([500, 502, 503, 504]);

interface PendingSessions {
  controller: AbortController;
  result: Promise<DietSession[]>;
  waiters: number;
}

let cached: { rows: DietSession[]; expiresAt: number } | undefined;
let pending: PendingSessions | undefined;

function tableTimeout() {
  return timeout('The House of Representatives session table request timed out.', {
    reason: 'upstream_timeout',
  });
}

function networkError(status?: number) {
  return serviceUnavailable('The House of Representatives session table is unavailable.', {
    reason: 'upstream_unavailable',
    retryable: status === undefined || TRANSIENT_STATUSES.has(status),
  });
}

function responseError(response: Response) {
  if (response.status === 403) {
    return serviceUnavailable('The House of Representatives denied access to the session table.', {
      reason: 'upstream_access_denied',
      retryable: false,
    });
  }
  if (response.status === 408) return tableTimeout();
  if (response.status === 429) {
    const header = response.headers.get('retry-after');
    const seconds =
      header && /^[0-9]+$/.test(header)
        ? Number(header)
        : Math.ceil((Date.parse(header ?? '') - Date.now()) / 1000);
    const retryAfter = Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : 1;
    return rateLimited('The House of Representatives session table is busy.', {
      reason: 'upstream_busy',
      retryAfter,
    });
  }
  return networkError(response.status);
}

async function retrieveSessions(cancellation: AbortSignal): Promise<DietSession[]> {
  const deadline = AbortSignal.timeout(DEADLINE_MS);
  const signal = AbortSignal.any([cancellation, deadline]);
  try {
    return await withRetry(
      async () => {
        const attemptTimeout = AbortSignal.timeout(ATTEMPT_MS);
        let body: ArrayBuffer;
        try {
          const response = await fetch(SESSION_TABLE_URL, {
            signal: AbortSignal.any([signal, attemptTimeout]),
            redirect: 'error',
          });
          if (!response.ok) {
            await response.body?.cancel();
            throw responseError(response);
          }
          body = await response.arrayBuffer();
        } catch (error) {
          signal.throwIfAborted();
          if (attemptTimeout.aborted) throw tableTimeout();
          if (error instanceof TypeError) throw networkError();
          throw error;
        }
        return parseSessionTable(body);
      },
      { operation: 'fetch Diet sessions', signal, maxRetries: 1, maxDelayMs: 10_000 },
    );
  } catch (error) {
    cancellation.throwIfAborted();
    if (deadline.aborted) throw tableTimeout();
    throw error;
  }
}

/** Get the current 24-hour snapshot, sharing in-flight work with independent callers. */
export async function getSessions(cancellation: AbortSignal): Promise<DietSession[]> {
  cancellation.throwIfAborted();
  if (cached && cached.expiresAt > performance.now()) return cached.rows;

  if (!pending) {
    const controller = new AbortController();
    const result = retrieveSessions(controller.signal)
      .then((rows) => {
        controller.signal.throwIfAborted();
        cached = { rows, expiresAt: performance.now() + CACHE_TTL_MS };
        return rows;
      })
      .finally(() => {
        if (pending?.controller === controller) pending = undefined;
      });
    pending = { controller, result, waiters: 0 };
  }

  const operation = pending;
  operation.waiters++;
  let cancel: () => void = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(requestCancelled('The session table request was cancelled.'));
    cancellation.addEventListener('abort', cancel, { once: true });
  });

  try {
    return await Promise.race([operation.result, cancelled]);
  } finally {
    cancellation.removeEventListener('abort', cancel);
    operation.waiters--;
    if (operation.waiters === 0 && pending === operation) {
      pending = undefined;
      operation.controller.abort();
    }
  }
}

/** Official attribution for the live Diet session table. */
export const sessionTableSource = { name: '衆議院', url: SESSION_TABLE_URL };
