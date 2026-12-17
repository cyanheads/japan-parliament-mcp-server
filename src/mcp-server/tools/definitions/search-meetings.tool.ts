/** @fileoverview Discover sittings in chronological order through NDL's order-zero header records. */
import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { extractAgenda } from '@/services/minutes/agenda.js';
import { AgendaPageSchema, pageAgenda } from '@/services/minutes/agenda-page.js';
import { matchEveryKeyword } from '@/services/minutes/keyword-matching.js';
import { MeetingMetadataSchema, toMeetingMetadata } from '@/services/minutes/meeting-metadata.js';
import { searchSpeeches } from '@/services/ndl/ndl-client.js';
import { formatKokkaiResult } from '../format-kokkai-result.js';
import {
  appliedSchema,
  makeSearch,
  meetingInputSchema,
  ndlSource,
  pageShape,
  readAnnotations,
} from '../search-filters.js';

export const searchMeetingsTool = tool('jpparl_search_meetings', {
  title: 'Search National Diet sittings',
  description:
    'Find National Diet sittings and their printed agendas, newest dated sittings first. Undated publications retain their source order. Keywords match only the sitting header (agenda and attendance), so use them for a Japanese bill title; for words said in debate, use jpparl_search_speeches. Omit every filter to list recent sittings. Each agenda window starts at the first item matching every term, or at zero when no item matches. Pass a returned issue_id to jpparl_get_meeting to read the minutes. In that call, set agenda_offset to 0 for earlier items or to the returned agenda.next_offset to continue.',
  annotations: readAnnotations,
  input: meetingInputSchema,
  output: z.object({
    ...pageShape,
    applied: appliedSchema
      .extend({ speech_order: z.literal(0).describe('Order of the source header record.') })
      .describe('Effective meeting filters and paging.'),
    records: z
      .array(
        MeetingMetadataSchema.extend({
          agenda: AgendaPageSchema.describe('Agenda window extracted from the meeting header.'),
        }).describe('One sitting or ancillary publication.'),
      )
      .describe('Matching sitting headers in source order.'),
  }),
  errors: [
    {
      reason: 'unsupported_keyword_syntax',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Disallowed keyword operator or quote',
      recovery:
        'Use space-separated Japanese terms in jpparl_search_meetings. For OR, call jpparl_search_meetings separately for each alternative.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'encoded_query_too_long',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Encoded request above 2,000 bytes, or an upstream 19020 attributable to query length',
      recovery:
        'Shorten the Japanese terms or split the filters into separate calls to jpparl_search_meetings.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'invalid_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Invalid date or range, a text filter holding only characters NDL ignores, NDL 19011–19014, 19018–19019, 19025 or 19028 where attributable to caller filters',
      recovery:
        'Check jpparl_list_reference with topic search_syntax and call jpparl_search_meetings with corrected filters.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'stale_start',
      code: JsonRpcErrorCode.ValidationError,
      when: 'start is past the last matching record (NDL 19004)',
      recovery: 'Restart jpparl_search_meetings at start 1 and use the returned next_start values.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'pacer_shed',
      code: JsonRpcErrorCode.RateLimited,
      when: 'No queue capacity or queue time exhausted',
      recovery: 'Wait for retryAfter seconds before calling jpparl_search_meetings again.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_busy',
      code: JsonRpcErrorCode.RateLimited,
      when: 'NDL 19001 or HTTP 429 after any retry',
      recovery: 'Wait for retryAfter seconds before calling jpparl_search_meetings again.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_timeout',
      code: JsonRpcErrorCode.Timeout,
      when: 'Network or call deadline exhausted',
      recovery: 'Call jpparl_search_meetings again after the source has had time to respond.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_unavailable',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'Network failure after retries or transient HTTP outage',
      recovery: 'Call jpparl_search_meetings again when the source is available.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_access_denied',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'HTTP 403 or an access-denied page',
      recovery: 'Wait for source access to recover before calling jpparl_search_meetings again.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'upstream_response_invalid',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'Bad success schema, a row outside the requested session, date or house, unknown diagnostics, or rejection of server-generated controls such as 19005/19006/19027',
      recovery: 'Use jpparl_search_meetings again when the source response is available.',
      thrownBy: 'service',
      retryable: false,
    },
  ],
  async handler(input, ctx) {
    const { params, applied, notices } = makeSearch(input, 'meetings');
    const page = await searchSpeeches(params, ctx.signal);
    const offsetOrMatch = matchEveryKeyword(applied.keywords) ?? 0;
    const agendaLimit = input.agenda_limit ?? 10;
    const records = page.speechRecord.map((row) => ({
      ...toMeetingMetadata(row),
      agenda: pageAgenda(extractAgenda(row.speech), agendaLimit, offsetOrMatch),
    }));
    if (records.length === 0)
      notices.push(
        'No matching sittings. For words spoken in the debate, use jpparl_search_speeches. To check current committee names, use jpparl_list_reference with topic standing_committees.',
      );
    if (records.some((row) => row.ocr))
      notices.push('Check machine-read text against the source PDF when available.');
    if (records.some((row) => row.agenda.status !== 'extracted'))
      notices.push(
        'An agenda was unavailable in one or more headers. Consult the original minutes or PDF.',
      );
    return {
      source: ndlSource,
      applied: { ...applied, start: page.startRecord, speech_order: 0 as const },
      total: page.numberOfRecords,
      returned: page.numberOfReturn,
      next_start: page.nextRecordPosition,
      truncated: page.nextRecordPosition !== null,
      records,
      notices,
    };
  },
  format: formatKokkaiResult,
});
