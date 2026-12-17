/** @fileoverview Search and excerpt original Japanese speeches from the Diet minutes. */
import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { MeetingMetadataSchema, toMeetingMetadata } from '@/services/minutes/meeting-metadata.js';
import { SpeechBodySchema, toSpeechBody } from '@/services/minutes/speech-body.js';
import { SpeechMetadataSchema, toSpeechMetadata } from '@/services/minutes/speech-metadata.js';
import { searchSpeeches } from '@/services/ndl/ndl-client.js';
import { roleInTagGuidance } from '@/services/reference/reference-data.js';
import { formatKokkaiResult } from '../format-kokkai-result.js';
import {
  appliedSchema,
  makeSearch,
  ndlSource,
  pageShape,
  readAnnotations,
  speechInputSchema,
  type TextFilters,
} from '../search-filters.js';

const counts = z
  .array(
    z
      .object({
        value: z.string().describe('Distinct source value.'),
        count: z.int().positive().describe('Occurrences on this page.'),
      })
      .describe('One distinct match.'),
  )
  .optional()
  .describe('Distinct field values and counts on the current page.');
const speechRow = MeetingMetadataSchema.extend({
  ...SpeechMetadataSchema.shape,
  body: SpeechBodySchema.describe('Original text or excerpt with its provenance.'),
}).describe('One matching speech.');
const filters = ['speaker', 'speaker_group', 'speaker_position'] as const;
function emptyNotices(terms: TextFilters) {
  const notices = [
    'No matching speeches. Broaden the date or text filters in jpparl_search_speeches.',
  ];
  if (
    [terms.keywords, terms.speaker].some(
      (term) =>
        term &&
        /\p{Script=Latin}/u.test(term) &&
        !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(term),
    )
  )
    notices.push(
      'Try Japanese keywords or a member’s Japanese name or hiragana reading in jpparl_search_speeches.',
    );
  if (terms.keywords && /[0-9０-９]/u.test(terms.keywords))
    notices.push(
      'Try printed kanji numerals in jpparl_search_speeches. See jpparl_list_reference with topic search_syntax.',
    );
  if (terms.speaker)
    notices.push('Use the bare name in speaker, without 君, 氏, 議員 or an office title.');
  if (terms.speaker_group)
    notices.push(
      'Use part of the official Japanese 会派 name. See jpparl_list_reference with topic search_syntax.',
    );
  if (terms.speaker_position) notices.push(roleInTagGuidance);
  if (terms.keywords)
    notices.push(
      'To look for a bill or attendance in the sitting header, use jpparl_search_meetings.',
    );
  return notices;
}
/** Speech search retains the upstream page membership when a name matches multiple speakers. */
export const searchSpeechesTool = tool('jpparl_search_speeches', {
  title: 'Search National Diet speeches',
  description:
    'Search Japanese National Diet speeches by topic, speaker, group, office, committee, or dates, newest dated sittings first. Keywords match the spoken text. Available text is excerpted to up to 480 Unicode code points near a local keyword match or from the opening if no term is matched locally. Set include_full_text for the whole speech. Pass speech_id to jpparl_get_meeting to read forward from that speech. To include earlier remarks, pass issue_id, include_text: true, and an earlier actual start_order. For NDL record registration and update timestamps, call jpparl_get_meeting with speech_id.',
  annotations: readAnnotations,
  input: speechInputSchema,
  output: z.object({
    ...pageShape,
    applied: appliedSchema
      .extend({
        speaker: z.string().optional().describe('Speaker substring.'),
        speaker_group: z.string().optional().describe('Group substring.'),
        speaker_position: z.string().optional().describe('Office substring.'),
        speaker_role: z.string().optional().describe('Speaker role.'),
        issue_id: z.string().optional().describe('Exact sitting.'),
        include_full_text: z.boolean().describe('Full speech text requested.'),
      })
      .describe('Effective speech filters and paging.'),
    records: z.array(speechRow).describe('Matching speeches in source order.'),
    page_matches: z
      .object({ speaker: counts, speaker_group: counts, speaker_position: counts })
      .describe('Distinct values and counts for ambiguous speaker-side filters on this page.'),
  }),
  errors: [
    {
      reason: 'missing_search_condition',
      code: JsonRpcErrorCode.ValidationError,
      when: 'No effective speech filter, or unexpected NDL 19007 on speech search',
      recovery:
        'Add a Japanese keyword, speaker, meeting, or date filter and call jpparl_search_speeches again.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'unsupported_keyword_syntax',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Disallowed keyword operator or quote',
      recovery:
        'Use space-separated Japanese terms in jpparl_search_speeches. For OR, call jpparl_search_speeches separately for each alternative.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'encoded_query_too_long',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Encoded request above 2,000 bytes, or an upstream 19020 attributable to query length',
      recovery:
        'Shorten the Japanese terms or split the filters into separate calls to jpparl_search_speeches.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'invalid_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Invalid date or range, a text filter holding only characters NDL ignores, NDL 19011–19014, 19018–19019, 19025 or 19028 where attributable to caller filters',
      recovery:
        'Check jpparl_list_reference with topic search_syntax and call jpparl_search_speeches with corrected filters.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'invalid_identifier',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Invalid ID shape, or 19026/19036 attributable to a supplied ID',
      recovery: 'Copy an issue_id from jpparl_search_meetings or jpparl_search_speeches.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'stale_start',
      code: JsonRpcErrorCode.ValidationError,
      when: 'start is past the last matching record (NDL 19004)',
      recovery: 'Restart jpparl_search_speeches at start 1 and use the returned next_start values.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'pacer_shed',
      code: JsonRpcErrorCode.RateLimited,
      when: 'No queue capacity or queue time exhausted',
      recovery: 'Wait for retryAfter seconds before calling jpparl_search_speeches again.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_busy',
      code: JsonRpcErrorCode.RateLimited,
      when: 'NDL 19001 or HTTP 429 after any retry',
      recovery: 'Wait for retryAfter seconds before calling jpparl_search_speeches again.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_timeout',
      code: JsonRpcErrorCode.Timeout,
      when: 'Network or call deadline exhausted',
      recovery: 'Call jpparl_search_speeches again after the source has had time to respond.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_unavailable',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'Network failure after retries or transient HTTP outage',
      recovery: 'Call jpparl_search_speeches again when the source is available.',
      thrownBy: 'service',
      retryable: true,
    },
    {
      reason: 'upstream_access_denied',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'HTTP 403 or an access-denied page',
      recovery: 'Wait for source access to recover before calling jpparl_search_speeches again.',
      thrownBy: 'service',
      retryable: false,
    },
    {
      reason: 'upstream_response_invalid',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'Bad success schema, a row outside the requested session, date or house, unknown diagnostics, or rejection of server-generated controls such as 19005/19006/19027',
      recovery: 'Use jpparl_search_speeches again when the source response is available.',
      thrownBy: 'service',
      retryable: false,
    },
  ],
  async handler(input, ctx) {
    const { params, applied, terms, notices, issueId } = makeSearch(input, 'speeches');
    const page = await searchSpeeches(params, ctx.signal);
    const records = page.speechRecord.map((row) => ({
      ...toMeetingMetadata(row),
      ...toSpeechMetadata(row),
      body: toSpeechBody(row.speech, input.include_full_text ?? false, terms.keywords),
    }));
    const page_matches: Partial<
      Record<(typeof filters)[number], { value: string; count: number }[]>
    > = {};
    for (const key of filters) {
      if (!terms[key]) continue;
      const occurrences = new Map<string, number>();
      for (const row of records) {
        const value = row[key];
        if (value !== null) occurrences.set(value, (occurrences.get(value) ?? 0) + 1);
      }
      if (occurrences.size > 1)
        page_matches[key] = Array.from(occurrences, ([value, count]) => ({ value, count }));
    }
    if (records.length === 0) notices.push(...emptyNotices(terms));
    if (records.some((row) => row.ocr))
      notices.push('Check machine-read text against the source PDF when available.');
    return {
      source: ndlSource,
      applied: {
        ...applied,
        start: page.startRecord,
        speaker: terms.speaker,
        speaker_group: terms.speaker_group,
        speaker_position: terms.speaker_position,
        speaker_role: input.speaker_role,
        issue_id: issueId,
        include_full_text: input.include_full_text ?? false,
      },
      total: page.numberOfRecords,
      returned: page.numberOfReturn,
      next_start: page.nextRecordPosition,
      truncated: page.nextRecordPosition !== null,
      records,
      page_matches,
      notices,
    };
  },
  format: formatKokkaiResult,
});
