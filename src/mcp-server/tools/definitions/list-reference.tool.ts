/**
 * @fileoverview National Diet sessions, house names, standing committees, era dates, and search syntax.
 * @module mcp-server/tools/definitions/list-reference
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';

import { formatKokkaiResult } from '@/mcp-server/tools/format-kokkai-result.js';
import { sharedInputs } from '@/mcp-server/tools/search-filters.js';
import { getSessions, sessionTableSource } from '@/services/reference/get-sessions.js';
import {
  committeesReference,
  erasReference,
  housesReference,
  searchSyntaxReference,
} from '@/services/reference/reference-data.js';

const topicSchema = z.enum(['sessions', 'houses', 'eras', 'standing_committees', 'search_syntax']);
const houseSchema = z.enum(['representatives', 'councillors', 'conference_committee']);
const dateSchema = z.iso.date();

const topicDataSchemas = {
  sessions: z
    .array(
      z
        .object({
          session: z.int().positive().describe('National Diet session number.'),
          type: z.string().describe('Session type in Japanese as printed in the table.'),
          convened_on: dateSchema.describe('Convening date in Gregorian YYYY-MM-DD.'),
          ended_on: dateSchema
            .nullable()
            .describe('End date in Gregorian YYYY-MM-DD, or null if blank in the table.'),
          dissolved: z.boolean().describe('Whether the table marks the end date as a dissolution.'),
        })
        .strict()
        .describe('One official Diet session.'),
    )
    .describe('Matching official session rows, newest first.'),
  houses: z
    .array(
      z
        .object({
          house: houseSchema.describe('Canonical house filter.'),
          japanese_name: z
            .string()
            .describe(
              'Japanese name sent to the NDL API. 両院協議会 selects all joint bicameral sittings.',
            ),
          aliases: z.array(z.string()).describe('Accepted Japanese aliases.'),
        })
        .strict()
        .describe('One house filter and its aliases.'),
    )
    .min(1)
    .describe(
      'Canonical house filters and aliases. Omit house in searches to search the entire corpus.',
    ),
  eras: z
    .object({
      eras: z
        .array(
          z
            .object({
              era: z.string().describe('Japanese era name.'),
              first_day: dateSchema.describe('First Gregorian day of the era.'),
              last_day: dateSchema
                .nullable()
                .describe('Last Gregorian day, or null for the ongoing era.'),
              source_url: z.string().describe('Official reference URL for the era start date.'),
            })
            .strict()
            .describe('One Japanese era with Gregorian boundaries.'),
        )
        .describe('Supported Japanese eras.'),
      notes: z.array(z.string()).describe('Accepted era date syntax and output conventions.'),
    })
    .strict()
    .describe('Japanese era dates and notation.'),
  standing_committees: z
    .array(
      z
        .object({
          house: z
            .enum(['representatives', 'councillors'])
            .describe('House of the standing committee.'),
          meeting_name: z.string().describe('Current statutory committee name in Japanese.'),
        })
        .strict()
        .describe('One statutory standing committee.'),
    )
    .min(1)
    .describe(
      'Current statutory standing committees. Use jpparl_search_meetings for historical and special committees.',
    ),
  search_syntax: z
    .object({
      rules: z
        .array(
          z
            .object({
              field: z.string().describe('Filter or continuation fields covered by the rule.'),
              rule: z.string().describe('Matching or calling convention.'),
            })
            .strict()
            .describe('One convention for a filter or continuation field.'),
        )
        .describe('Rules for searching and reading minutes.'),
      notes: z.array(z.string()).describe('Corpus-wide search behavior and tips.'),
      help_url: z.string().describe('URL of the NDL search help page.'),
    })
    .strict()
    .describe('Filter syntax and continuation rules.'),
};

/** Look up official reference data and guidance for searching the National Diet minutes. */
export const listReferenceTool = tool('jpparl_list_reference', {
  title: 'Look up National Diet reference data',
  description:
    'Look up Diet session dates, house names and aliases, current standing committees, Japanese era dates, or syntax for searching the minutes.',
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  input: z
    .object({
      topic: topicSchema.describe(
        'sessions: Diet session numbers and dates, read live from the House of Representatives. houses: house filter values and aliases. eras: Japanese era boundaries and date syntax. standing_committees: current statutory committee names. search_syntax: filter matching and paging rules.',
      ),
      session_from: sharedInputs.session_from,
      session_to: sharedInputs.session_to,
    })
    .strict(),
  output: z
    .object({
      topic: topicSchema.describe('Requested reference topic.'),
      notices: z
        .array(z.string())
        .optional()
        .describe('Guidance on the joint house filter or an empty session selection.'),
      data: z
        .union([
          topicDataSchemas.sessions,
          topicDataSchemas.houses,
          topicDataSchemas.eras,
          topicDataSchemas.standing_committees,
          topicDataSchemas.search_syntax,
        ])
        .describe('Reference data in the schema for the selected topic.'),
      source: z
        .object({
          name: z.string().describe('Publisher of the reference data.'),
          url: z.string().describe('URL of the official reference page.'),
        })
        .describe('Primary source for the selected topic.'),
    })
    .superRefine(({ topic, data }, ctx) => {
      if (!topicDataSchemas[topic].safeParse(data).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['data'],
          message: 'Data must match the selected topic.',
        });
      }
    }),
  errors: [
    {
      reason: 'invalid_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Session bounds accompany another topic or the first session exceeds the last.',
      recovery:
        'Use session bounds only with topic sessions. Supply either bound for one session or both in ascending order.',
      retryable: false,
    },
    {
      reason: 'session_table_invalid',
      thrownBy: 'service',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'The House of Representatives session table is unparseable or contains mismatched rows.',
      recovery:
        'Consult the House of Representatives session table and call jpparl_list_reference with topic sessions when the table is available.',
      retryable: false,
    },
    {
      reason: 'upstream_timeout',
      thrownBy: 'service',
      code: JsonRpcErrorCode.Timeout,
      when: 'The session table network attempt or request deadline expired.',
      recovery: 'Call jpparl_list_reference again after the source has had time to respond.',
      retryable: true,
    },
    {
      reason: 'upstream_unavailable',
      thrownBy: 'service',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'The session table could not be fetched.',
      recovery: 'Call jpparl_list_reference again when the source is available.',
      retryable: true,
    },
    {
      reason: 'upstream_access_denied',
      thrownBy: 'service',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'The session table source denied access.',
      recovery: 'Wait for source access to recover before calling jpparl_list_reference again.',
      retryable: false,
    },
    {
      reason: 'upstream_busy',
      thrownBy: 'service',
      code: JsonRpcErrorCode.RateLimited,
      when: 'The session table source returned HTTP 429.',
      recovery: 'Wait for retryAfter seconds before calling jpparl_list_reference again.',
      retryable: true,
    },
  ],
  async handler({ topic, session_from, session_to }, ctx) {
    const first = session_from ?? session_to;
    const last = session_to ?? session_from;
    if (first !== undefined && topic !== 'sessions')
      throw ctx.fail('invalid_filter', 'Session bounds apply only to the sessions topic.');
    switch (topic) {
      case 'sessions': {
        if (first !== undefined && last !== undefined && first > last)
          throw ctx.fail('invalid_filter', 'session_from must be at or before session_to.');
        const rows = await getSessions(ctx.signal);
        const data =
          first !== undefined && last !== undefined
            ? rows.filter(({ session }) => session >= first && session <= last)
            : rows;
        return {
          topic,
          data,
          source: sessionTableSource,
          ...(data.length === 0 && {
            notices: [
              `No matching sessions. The newest listed session is ${Math.max(...rows.map(({ session }) => session))}.`,
            ],
          }),
        };
      }
      case 'houses':
        return housesReference;
      case 'eras':
        return erasReference;
      case 'standing_committees':
        return committeesReference;
      case 'search_syntax':
        return searchSyntaxReference;
    }
  },
  format: formatKokkaiResult,
});
