/** @fileoverview Page through a meeting's speaker outline or read speech text at an exact order. */
import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { extractAgenda } from '@/services/minutes/agenda.js';
import { AgendaPageSchema, pageAgenda } from '@/services/minutes/agenda-page.js';
import { MeetingMetadataSchema, toMeetingMetadata } from '@/services/minutes/meeting-metadata.js';
import {
  MeetingSpeechMetadataSchema,
  toMeetingSpeechMetadata,
  toMeetingSpeechText,
} from '@/services/minutes/speech-metadata.js';
import { getMeeting } from '@/services/ndl/ndl-client.js';
import { formatKokkaiResult } from '../format-kokkai-result.js';
import {
  clampedNotice,
  ndlSource,
  optionalId,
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
    agenda: AgendaPageSchema.optional().describe('Agenda window from the order-zero record.'),
    total_speeches: integer.optional().describe('Full meeting row count, including the header.'),
    returned: integer.optional().describe('Speech rows returned.'),
    start_order: integer
      .nullable()
      .optional()
      .describe('Starting speech order, or null in an empty outline.'),
    limit: integer.positive().optional().describe('Effective outline or text page size.'),
    next_order: integer
      .nullable()
      .optional()
      .describe(
        'Next actual speech order, or null at the end. Pass it as start_order with the issue_id, limit and same mode.',
      ),
    truncated: z.boolean().optional().describe('A later page exists when true.'),
    speeches: z
      .array(
        MeetingSpeechMetadataSchema.extend({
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
/** Page through the outline or original speeches of the same cached sitting. */
export const getMeetingTool = tool('jpparl_get_meeting', {
  title: 'Read National Diet minutes',
  description:
    'Read National Diet minutes by issue_id or speech_id. An issue_id opens the speaker outline at the first available order, 50 rows by default. Set include_text for original Japanese text, 10 rows by default from order zero. A speech_id opens text at that exact speech. Continue speeches with issue_id, next_order as start_order, and the same limit and mode. Continue agenda items independently with agenda.next_offset as agenda_offset.',
  annotations: readAnnotations,
  input: z.strictObject({
    issue_id: optionalId('issue').describe(
      'Sitting ID of 21 ASCII letters or digits from jpparl_search_meetings or jpparl_search_speeches, such as 100115254X00119470520. Use exactly one of issue_id and speech_id.',
    ),
    speech_id: optionalId('speech').describe(
      'Speech ID from jpparl_search_speeches or an outline, such as 100115254X00119470520_025: the sitting ID, an underscore, and a 3–4 digit speech order.',
    ),
    include_text: z
      .boolean()
      .optional()
      .describe('Return a page of original Japanese text. Implied by a speech ID.'),
    start_order: integer
      .optional()
      .describe('Exact first speech order for an issue-ID page. Zero opens the header.'),
    limit: z
      .int()
      .positive()
      .optional()
      .describe(
        'Rows per page, default 50 in outline mode or 10 in text mode. Values above 100 are reduced to 100.',
      ),
    agenda_limit: z.int().positive().optional().describe('Agenda items per page, default 50.'),
    agenda_offset: integer
      .optional()
      .describe('Zero-based agenda position, default 0. Pass agenda.next_offset to continue.'),
  }),
  output: detail,
  errors: [
    {
      reason: 'invalid_identifier',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Invalid ID shape, or 19026/19036 attributable to a supplied ID',
      recovery:
        'Copy the issue_id from jpparl_search_meetings or the speech_id from jpparl_search_speeches.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'invalid_lookup_options',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Conflicting get-meeting IDs, mode, or page controls',
      recovery:
        'Call jpparl_get_meeting with exactly one ID. Use issue_id to set a starting order, or use speech_id with include_text omitted or true.',
      retryable: false,
    },
    {
      reason: 'pacer_shed',
      code: JsonRpcErrorCode.RateLimited,
      when: 'No queue capacity or queue time exhausted',
      recovery: 'Wait for retryAfter seconds before calling jpparl_get_meeting again.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_busy',
      code: JsonRpcErrorCode.RateLimited,
      when: 'NDL 19001 or HTTP 429 after any retry',
      recovery: 'Wait for retryAfter seconds before calling jpparl_get_meeting again.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_timeout',
      code: JsonRpcErrorCode.Timeout,
      when: 'Network or call deadline exhausted',
      recovery: 'Call jpparl_get_meeting again after the source has had time to respond.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_unavailable',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'Network failure after retries or transient HTTP outage',
      recovery: 'Call jpparl_get_meeting again when the source is available.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_access_denied',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'HTTP 403 or an access-denied page',
      recovery: 'Wait for source access to recover before calling jpparl_get_meeting again.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'upstream_response_invalid',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'Bad success schema, unknown diagnostics, or rejection of server-generated controls such as 19005/19006/19027',
      recovery: 'Use jpparl_get_meeting again when the source response is available.',
      thrownBy: 'service',
      retryable: false,
    },
  ],
  async handler(input, ctx) {
    const { start_order } = input;
    const rawId = input.issue_id || input.speech_id;
    if (!rawId || (input.issue_id && input.speech_id))
      throw ctx.fail('invalid_lookup_options', 'Supply exactly one of issue_id and speech_id.');
    const canonical = validId(rawId, input.speech_id ? 'speech' : 'issue');
    const speech_id = input.speech_id ? canonical : undefined;
    const id = canonical.slice(0, 21);
    const text = input.include_text ?? Boolean(speech_id);
    if (speech_id && (!text || start_order !== undefined))
      throw ctx.fail(
        'invalid_lookup_options',
        'A speech_id already selects its starting order and requires include_text to be true or omitted.',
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
          'Use jpparl_search_meetings to find the sitting and pass its issue_id to jpparl_get_meeting.',
        source: ndlSource,
      };
    const meeting = toMeetingMetadata(record);
    const ordered = record.speechRecord.toSorted((a, b) => a.speechOrder - b.speechOrder);
    const order = speech_id ? Number(speech_id.slice(22)) : (start_order ?? (text ? 0 : undefined));
    const index = order === undefined ? 0 : ordered.findIndex((row) => row.speechOrder === order);
    if (index < 0 && (speech_id || ordered.length > 0 || start_order !== undefined)) {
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
              'Use jpparl_get_meeting with this issue_id to see available speech IDs and orders. Continue with next_order as start_order.',
          }
        : {
            ...miss,
            start_order: order,
            reason: 'order_not_found' as const,
            guidance:
              'Use jpparl_get_meeting with this issue_id to see available speech orders. Continue with next_order as start_order.',
          };
    }
    const limit = Math.min(input.limit ?? (text ? 10 : 50), 100);
    // An empty roster with the default text start has no order-zero row.
    const pageStart = Math.max(index, 0);
    const rows = ordered.slice(pageStart, pageStart + limit);
    const speeches = text ? rows.map(toMeetingSpeechText) : rows.map(toMeetingSpeechMetadata);
    const agenda = pageAgenda(
      extractAgenda(ordered.find((row) => row.speechOrder === 0)?.speech),
      input.agenda_limit ?? 50,
      input.agenda_offset ?? 0,
    );
    const notices: string[] = [];
    if (input.limit !== undefined && input.limit > limit) notices.push(clampedNotice(input.limit));
    if (meeting.ocr) notices.push('Check machine-read text against the source PDF when available.');
    if (agenda.status !== 'extracted')
      notices.push(
        'An agenda was unavailable in this header. Consult the original minutes or PDF.',
      );
    if (text && rows.some((row) => !row.speech))
      notices.push('Some speech text is unavailable. Consult the source PDF when available.');
    const nextOrder = ordered[pageStart + rows.length]?.speechOrder ?? null;
    return {
      found: true,
      mode: text ? ('text' as const) : ('outline' as const),
      meeting,
      agenda,
      total_speeches: ordered.length,
      returned: speeches.length,
      start_order: order ?? rows[0]?.speechOrder ?? null,
      limit,
      next_order: nextOrder,
      truncated: nextOrder !== null,
      speeches,
      notices,
      source: ndlSource,
    };
  },
  format: formatKokkaiResult,
});
