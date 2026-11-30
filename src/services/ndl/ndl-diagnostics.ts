/**
 * @fileoverview Classification of NDL diagnostic envelopes and HTTP failures.
 * @module services/ndl/ndl-diagnostics
 */

import {
  rateLimited,
  serviceUnavailable,
  timeout,
  validationError,
} from '@cyanheads/mcp-ts-core/errors';
import { z } from 'zod';

const jsonDiagnostics = z.object({
  message: z.string().optional(),
  details: z.array(z.string()).optional(),
});

const callerFilters = [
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
  'speaker',
  'speakerGroup',
  'speakerPosition',
  'speakerRole',
];
const fieldsByDiagnostic = new Map<number, readonly string[]>([
  [19012, ['from']],
  [19013, ['until']],
  [19014, ['from', 'until']],
  [19018, ['from']],
  [19019, ['until']],
  [19025, ['closing']],
  [19028, ['speakerRole']],
]);

/** Report a source failure without including the payload or request URL. */
export function invalidResponse(data: { status?: number; upstreamCode?: number } = {}) {
  return serviceUnavailable('The National Diet Library returned an invalid response.', {
    reason: 'upstream_response_invalid',
    retryable: false,
    ...data,
  });
}

/** Report that an NDL network attempt or the overall operation ran out of time. */
export function sourceTimeout(status?: number) {
  return timeout('The National Diet Library request timed out.', {
    reason: 'upstream_timeout',
    ...(status === undefined ? {} : { status }),
  });
}

/** Report a transient outage or a failed exchange without carrying raw request data. */
export function sourceUnavailable(status?: number) {
  return serviceUnavailable('The National Diet Library request failed.', {
    reason: 'upstream_unavailable',
    ...(status === undefined ? {} : { status }),
  });
}

/**
 * Parse only NDL's documented XML diagnostic grammar. Each element and its
 * nesting are fixed. No declaration other than the XML prolog is accepted and
 * no entities are expanded.
 */
function xmlMessages(body: string): string[] {
  const envelope =
    /^(?:<\?xml\s+[^<>]*\?>\s*)?<data>\s*<diagnostics>([\s\S]*?)<\/diagnostics>\s*<\/data>$/.exec(
      body,
    );
  if (!envelope?.[1]) throw invalidResponse();
  const entry =
    /\s*<diagnostic>\s*<message>([^<]*)<\/message>((?:\s*<details>[^<]*<\/details>)*)\s*<\/diagnostic>/y;
  const messages: string[] = [];
  const content = envelope[1].trim();
  while (entry.lastIndex < content.length) {
    const match = entry.exec(content);
    if (!match?.[1]) throw invalidResponse();
    messages.push(match[1]);
    for (const detail of (match[2] ?? '').matchAll(/<details>([^<]*)<\/details>/g)) {
      if (detail[1]) messages.push(detail[1]);
    }
  }
  return messages;
}

function diagnosticError(
  codes: readonly number[],
  url: URL,
  response: Response,
  maxQueryBytes: number,
) {
  const { status, headers } = response;
  if (codes.includes(19001)) {
    return rateLimited('The National Diet Library is busy.', {
      reason: 'upstream_busy',
      upstreamCode: 19001,
      status,
      retryAfter: headers.get('retry-after'),
    });
  }
  const { searchParams } = url;
  const start = Number(searchParams.get('startRecord'));
  for (const upstreamCode of codes) {
    const data = { upstreamCode, status, retryable: false };
    // NDL 19004: startRecord outside 1 through the result count.
    if (upstreamCode === 19004 && start > 1) {
      return validationError(`start ${start} is past the last matching record.`, {
        ...data,
        reason: 'stale_start',
      });
    }
    if (
      upstreamCode === 19007 &&
      url.pathname.endsWith('/speech') &&
      !searchParams.has('speechNumber')
    ) {
      return validationError('NDL requires a speech search filter.', {
        ...data,
        reason: 'missing_search_condition',
      });
    }
    if (upstreamCode === 19020 && url.search.length - 1 >= maxQueryBytes) {
      return validationError('NDL rejected the query length.', {
        ...data,
        reason: 'encoded_query_too_long',
        encoded_bytes: url.search.length - 1,
        max_bytes: maxQueryBytes,
      });
    }
    if ((upstreamCode === 19026 || upstreamCode === 19036) && searchParams.has('issueID')) {
      return validationError('NDL rejected the issueID filter.', {
        ...data,
        reason: 'invalid_identifier',
      });
    }
    const field = fieldsByDiagnostic.get(upstreamCode)?.find((key) => searchParams.has(key));
    if (field) {
      return validationError(`NDL rejected the ${field} filter.`, {
        ...data,
        reason: 'invalid_filter',
      });
    }
  }
  const upstreamCode = codes[0];
  if (
    upstreamCode === 19011 &&
    codes.length === 1 &&
    callerFilters.some((key) => searchParams.has(key))
  ) {
    return validationError('NDL rejected the supplied speech search filters.', {
      upstreamCode,
      status,
      reason: 'invalid_filter',
      retryable: false,
    });
  }
  return invalidResponse({ status, ...(upstreamCode === undefined ? {} : { upstreamCode }) });
}

/** Return an untrusted JSON value after classifying any upstream failure. */
export function decodeNdlResponse(
  body: string,
  url: URL,
  response: Response,
  maxQueryBytes: number,
): unknown {
  const { status, headers } = response;
  const text = body.trim();
  if (
    status === 403 ||
    (/^(?:<!doctype\s+html\b|<html\b|<\?xml\b[^>]*\?>\s*<html\b|<head\b|<body\b)/i.test(text) &&
      /\b(?:access denied|request blocked|forbidden|you have been blocked)\b|アクセス.{0,25}(?:拒否|制限)/i.test(
        text,
      ))
  ) {
    throw serviceUnavailable('Access to the National Diet Library was denied.', {
      reason: 'upstream_access_denied',
      retryable: false,
      status,
    });
  }

  let payload: unknown;
  let messages: readonly string[] | undefined;
  if (
    text.startsWith('<') &&
    /<diagnostics\b|<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text) &&
    !/^<!DOCTYPE\s+html\b/i.test(text)
  ) {
    messages = xmlMessages(text);
  } else if (text.startsWith('{')) {
    try {
      payload = JSON.parse(text);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      if (response.ok) throw invalidResponse({ status });
    }
    const diagnostic = jsonDiagnostics.safeParse(payload);
    if (
      diagnostic.success &&
      (diagnostic.data.message !== undefined || diagnostic.data.details !== undefined)
    ) {
      messages = [diagnostic.data.message ?? '', ...(diagnostic.data.details ?? [])];
    }
  }
  if (messages) {
    const codes = messages.flatMap((message) => {
      const match = /^\s*(?:\(\d{1,4}\)\s*)?\((\d{5})\)/.exec(message);
      return match ? [Number(match[1])] : [];
    });
    throw diagnosticError(codes, url, response, maxQueryBytes);
  }
  if (status === 429) {
    throw rateLimited('The National Diet Library is busy.', {
      reason: 'upstream_busy',
      status,
      retryAfter: headers.get('retry-after'),
    });
  }
  if (status === 408 || status === 504) throw sourceTimeout(status);
  if (status === 500 || status === 502 || status === 503) throw sourceUnavailable(status);
  if (!response.ok || payload === undefined) throw invalidResponse({ status });
  return payload;
}
