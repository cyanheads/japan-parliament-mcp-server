/** @fileoverview Read a complete meeting outline or page through speech text at an exact order. */
import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { AgendaSchema, extractAgenda } from '@/services/minutes/agenda.js';
import { MeetingMetadataSchema, toMeetingMetadata } from '@/services/minutes/meeting-metadata.js';
import {
  SpeechMetadataSchema,
  toSpeechMetadata,
  toSpeechText,
} from '@/services/minutes/speech-metadata.js';
import { getMeeting } from '@/services/ndl/ndl-client.js';
import { formatKokkaiResult } from '../format-kokkai-result.js';
import {
  clampedNotice,
  ndlSource,
  optionalFilter,
  readAnnotations,
  sourceSchema,
  validId,
} from '../search-filters.js';

const integer = z.int().nonnegative();
const detail = z
  .object({
    found: z.boolean().describe('Whether the requested meeting and speech position exist.'),
    source: sourceSchema,
    mode: z.enum(['outline', 'text']).optional().describe('Successful result mode.'),
    meeting: MeetingMetadataSchema.optional().describe('Sitting metadata.'),
    agenda: AgendaSchema.optional().describe('Agenda from the order-zero record.'),
    total_speeches: integer.optional().describe('Full meeting row count, including the header.'),
    returned: integer.optional().describe('Speech rows returned.'),
    start_order: integer
      .nullable()
      .optional()
      .describe('Requested text starting order, or null in an outline.'),
    limit: integer
      .positive()
      .nullable()
      .optional()
      .describe('Effective text page size, or null in an outline.'),
    next_order: integer
      .nullable()
      .optional()
      .describe(
        'Next actual speech order, or null. Continue with issue_id, include_text and start_order.',
      ),
    truncated: z.boolean().optional().describe('A later text page exists when true.'),
    speeches: z
      .array(
        SpeechMetadataSchema.extend({
          text: z
            .string()
            .nullable()
            .optional()
            .describe('Verbatim body in text mode; absent in an outline.'),
        }).describe('One speech or header row.'),
      )
      .optional()
      .describe('Speech outline or page of original text.'),
    notices: z.array(z.string()).optional().describe('Guidance for the returned records.'),
    reason: z
      .enum(['meeting_not_found', 'speech_not_found', 'order_not_found'])
      .optional()
      .describe('Lookup miss reason.'),
    issue_id: z.string().optional().describe('Meeting identifier on a miss.'),
    speech_id: z.string().optional().describe('Unknown exact speech identifier.'),
    meeting_url: z.string().optional().describe('Source minutes when the sitting exists.'),
    guidance: z.string().optional().describe('How to recover from a lookup miss.'),
  })
  .superRefine((row, ctx) => {
    if (row.found) {
      if (
        !row.mode ||
        !row.meeting ||
        !row.agenda ||
        row.total_speeches === undefined ||
        row.returned === undefined ||
        !row.speeches ||
        !row.notices ||
        row.limit === undefined ||
        row.start_order === undefined ||
        row.next_order === undefined ||
        row.reason ||
        row.guidance ||
        row.issue_id ||
        row.speech_id ||
        row.meeting_url ||
        row.returned !== row.speeches.length ||
        row.speeches.some((speech) => 'text' in speech !== (row.mode === 'text'))
      )
        ctx.addIssue({ code: 'custom', message: 'Incomplete meeting result.' });
    } else if (
      !row.reason ||
      !row.guidance ||
      !row.issue_id ||
      row.speeches ||
      row.meeting ||
      row.mode
    )
      ctx.addIssue({ code: 'custom', message: 'Incomplete lookup miss.' });
  });
/** Read surrounding speeches from the same cached sitting as its complete outline. */
export const getMeetingTool = tool('kokkai_get_meeting', {
  description:
    'Read National Diet minutes by issue_id or speech_id. An issue ID returns the complete speaker outline. Set include_text for a page of original text. A speech ID opens the exchange at that exact speech.',
  annotations: readAnnotations,
  input: z.strictObject({
    issue_id: optionalFilter(z.string()).describe('21-character sitting ID. Use exactly one ID.'),
    speech_id: optionalFilter(z.string()).describe(
      'Sitting ID followed by an underscore and 3–4 speech-order digits.',
    ),
    include_text: z
      .boolean()
      .optional()
      .describe('Return a page of original Japanese text. Implied by a speech ID.'),
    start_order: integer
      .optional()
      .describe('Exact first speech order for an issue-ID text page. Zero opens the header.'),
    limit: z
      .int()
      .positive()
      .optional()
      .describe('Text rows per page, default 10. Values above 100 are reduced to 100.'),
  }),
  output: detail,
  errors: [
    {
      reason: 'invalid_identifier',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Invalid ID shape, or 19026/19036 attributable to a supplied ID',
      recovery:
        'Copy the issue_id from kokkai_search_meetings or the speech_id from kokkai_search_speeches.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'invalid_lookup_options',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Conflicting get-meeting IDs, mode, or page controls',
      recovery:
        'Call kokkai_get_meeting with exactly one ID. For an issue_id, set include_text to true before supplying page controls.',
      retryable: false,
    },
    {
      reason: 'pacer_shed',
      code: JsonRpcErrorCode.RateLimited,
      when: 'No queue capacity or queue time exhausted',
      recovery: 'Wait for retryAfter seconds before calling kokkai_get_meeting again.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_busy',
      code: JsonRpcErrorCode.RateLimited,
      when: 'NDL 19001 or HTTP 429 after any retry',
      recovery: 'Wait for retryAfter seconds before calling kokkai_get_meeting again.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_timeout',
      code: JsonRpcErrorCode.Timeout,
      when: 'Network or call deadline exhausted',
      recovery: 'Call kokkai_get_meeting again after the source has had time to respond.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_unavailable',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'Network failure after retries or transient HTTP outage',
      recovery: 'Call kokkai_get_meeting again when the source is available.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_access_denied',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'HTTP 403 or an access-denied page',
      recovery: 'Wait for source access to recover before calling kokkai_get_meeting again.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'upstream_response_invalid',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'Bad success schema, unknown diagnostics, or rejection of server-generated controls such as 19005/19006/19027',
      recovery: 'Use kokkai_get_meeting again when the source response is available.',
      thrownBy: 'service',
      retryable: false,
    },
  ],
  async handler(input, ctx) {
    const { issue_id, speech_id, start_order } = input;
    const id = issue_id ?? speech_id?.slice(0, 21);
    if (!id || (issue_id && speech_id))
      throw ctx.fail('invalid_lookup_options', 'Supply exactly one of issue_id and speech_id.');
    if (issue_id) validId(issue_id, 'issue');
    if (speech_id) validId(speech_id, 'speech');
    const text = input.include_text ?? Boolean(speech_id);
    if (
      (speech_id && (!text || start_order !== undefined)) ||
      (!text && (start_order !== undefined || input.limit !== undefined))
    )
      throw ctx.fail(
        'invalid_lookup_options',
        'Use paging controls with an issue_id and include_text. A speech_id already selects its starting order.',
      );
    const record = await getMeeting(id, ctx.signal);
    if (!record)
      return {
        found: false,
        reason: 'meeting_not_found' as const,
        issue_id: id,
        ...(speech_id ? { speech_id } : {}),
        ...(start_order === undefined ? {} : { start_order }),
        guidance:
          'Use kokkai_search_meetings to find the sitting and pass its issue_id to kokkai_get_meeting.',
        source: ndlSource,
      };
    const meeting = toMeetingMetadata(record);
    const ordered = record.speechRecord.toSorted((a, b) => a.speechOrder - b.speechOrder);
    const order = speech_id ? Number(speech_id.slice(22)) : (start_order ?? 0);
    const index = text ? ordered.findIndex((row) => row.speechOrder === order) : 0;
    if (text && index < 0 && (speech_id || ordered.length > 0 || start_order !== undefined)) {
      const miss = {
        found: false,
        issue_id: id,
        meeting_url: meeting.meeting_url,
        source: ndlSource,
      };
      return speech_id
        ? {
            ...miss,
            speech_id,
            reason: 'speech_not_found' as const,
            guidance:
              'Use kokkai_get_meeting with this issue_id alone to see the available speech IDs and orders.',
          }
        : {
            ...miss,
            start_order: order,
            reason: 'order_not_found' as const,
            guidance:
              'Use kokkai_get_meeting with this issue_id alone to see the available speech orders.',
          };
    }
    const limit = Math.min(input.limit ?? 10, 100);
    // A negative index can reach here only for an empty roster at the default start.
    const pageStart = Math.max(index, 0);
    const speeches = text
      ? ordered.slice(pageStart, pageStart + limit).map(toSpeechText)
      : ordered.map(toSpeechMetadata);
    const agenda = extractAgenda(ordered.find((row) => row.speechOrder === 0)?.speech);
    const notices: string[] = [];
    if ((input.limit ?? 0) > 100) notices.push(clampedNotice);
    if (meeting.ocr) notices.push('Check machine-read text against the source PDF when available.');
    if (agenda.status !== 'extracted')
      notices.push(
        'An agenda was unavailable in this header. Consult the original minutes or PDF.',
      );
    if (text && speeches.some((row) => 'text' in row && !row.text))
      notices.push('Some speech text is unavailable. Consult the source PDF when available.');
    const nextOrder = text ? (ordered[pageStart + speeches.length]?.speechOrder ?? null) : null;
    return {
      found: true,
      mode: text ? ('text' as const) : ('outline' as const),
      meeting,
      agenda,
      total_speeches: ordered.length,
      returned: speeches.length,
      start_order: text ? order : null,
      limit: text ? limit : null,
      next_order: nextOrder,
      truncated: nextOrder !== null,
      speeches,
      notices,
      source: ndlSource,
    };
  },
  format: formatKokkaiResult,
});
