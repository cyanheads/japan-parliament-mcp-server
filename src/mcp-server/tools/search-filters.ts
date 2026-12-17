/** @fileoverview Public search filters and their normalized NDL query parameters. */
import { z } from '@cyanheads/mcp-ts-core';
import { validationError } from '@cyanheads/mcp-ts-core/errors';
import { isSearchable } from '@/services/minutes/keyword-matching.js';
import { parseDietDate } from '@/services/reference/diet-date.js';
import { roleInTagGuidance } from '@/services/reference/reference-data.js';

export const ndlSource = { name: '国会会議録検索システム', url: 'https://kokkai.ndl.go.jp/' };
export const sourceSchema = z
  .object({
    name: z.string().describe('Original source name.'),
    url: z.string().describe('Official source URL.'),
  })
  .describe('Attribution for this result.');
export const readAnnotations = { readOnlyHint: true, idempotentHint: true, openWorldHint: true };
export const clampedNotice = (requested: number) =>
  `limit ${requested} was reduced to 100, the per-call maximum.`;

export function optionalFilter<T extends z.ZodType>(schema: T) {
  return z
    .preprocess(
      (value) => (typeof value === 'string' ? value.trim() || undefined : value),
      schema.optional(),
    )
    .optional();
}
export const houseNames = {
  representatives: '衆議院',
  councillors: '参議院',
  conference_committee: '両院協議会',
} as const;
const house = z.enum([
  'representatives',
  'councillors',
  'conference_committee',
  '衆議院',
  '参議院',
  '両院',
  '両院協議会',
]);
const term = optionalFilter(z.string());
const issueIdShape = '[0-9a-zA-Z]{21}';
const idShapes = { issue: issueIdShape, speech: `${issueIdShape}_[0-9]{3,4}` };
const idPatterns = {
  issue: new RegExp(`^${idShapes.issue}$`, 'u'),
  speech: new RegExp(`^${idShapes.speech}$`, 'u'),
};

/** Advertise the raw-input ID grammar while retaining the handler's typed validation errors. */
export function optionalId(kind: keyof typeof idShapes) {
  return optionalFilter(z.string()).meta({
    pattern: String.raw`^(?:\s*|\s*${idShapes[kind]}\s*)$`,
  });
}

// Form clients validate the advertised schema before submitting empty select fields.
const blankField = z.string().regex(/^\s*$/u).pipe(z.literal('')).describe('Blank means omitted.');
const count = z.int().positive();
/** Default page size per search tool; an excerpt row weighs several times a sitting row. */
const defaultLimits = { speeches: 10, meetings: 25 } as const;
const limitInput = (fallback: number) =>
  count
    .optional()
    .describe(`Number of results, default ${fallback}. Values above 100 are reduced to 100.`);
export const sharedInputs = {
  keywords: term.describe(
    'Japanese terms separated by spaces, all of which must match (AND). Write numerals as printed, such as 百兆円. Double quotes and standalone uppercase AND, OR, and NOT are rejected.',
  ),
  house: optionalFilter(z.union([house.describe('House name or alias.'), blankField])).describe(
    'Omit to search all houses. conference_committee, 両院 and 両院協議会 select all joint bicameral sittings. Add meeting_name "両院協議会" to find conference committees.',
  ),
  meeting_name: term.describe(
    'Part of a Japanese sitting or committee name, or its hiragana reading (予算委員会 or よさんいいんかい). Write one name without a space, because spaces separate alternatives (OR).',
  ),
  from: term.describe(
    'Inclusive first date as YYYY-MM-DD, YYYY/M/D, YYYY年M月D日, or a Japanese era date such as 令和7年5月1日.',
  ),
  until: term.describe(
    'Inclusive last date as YYYY-MM-DD, YYYY/M/D, YYYY年M月D日, or a Japanese era date such as 令和7年5月1日.',
  ),
  session_from: count
    .max(999)
    .optional()
    .describe('First Diet session, or exact session when used alone.'),
  session_to: count
    .max(999)
    .optional()
    .describe('Last Diet session, or exact session when used alone.'),
  issue_from: z
    .int()
    .min(0)
    .max(999)
    .optional()
    .describe('First issue number, or exact issue when used alone.'),
  issue_to: z
    .int()
    .min(0)
    .max(999)
    .optional()
    .describe('Last issue number, or exact issue when used alone.'),
  closing_only: z
    .boolean()
    .optional()
    .describe('Only sittings held while the Diet was not in session (閉会中).'),
  start: count
    .optional()
    .describe(
      'One-based result position. Start at 1, then pass the previous next_start with the same filters and limit. For the oldest dated matches in a nonempty search, use max(1, total - applied.limit + 1) with the same filters and limit.',
    ),
  limit: limitInput(defaultLimits.meetings),
};
export const speechInputs = {
  ...sharedInputs,
  limit: limitInput(defaultLimits.speeches),
  speaker: term.describe(
    'Part of a Japanese speaker name, or a member’s hiragana reading (石破茂 or いしばしげる). Write one name without a space, because spaces separate alternatives (OR).',
  ),
  speaker_group: term.describe(
    'Part of the official Japanese parliamentary group (会派) name, such as 自由民主党.',
  ),
  speaker_position: term.describe(
    `Part of the speaker’s Japanese office or affiliation, such as 内閣総理大臣. ${roleInTagGuidance}`,
  ),
  speaker_role: optionalFilter(
    z.union([z.enum(['証人', '参考人', '公述人']).describe('Japanese speaker role.'), blankField]),
  ).describe(
    `証人 (sworn witness), 参考人 (invited unsworn witness), or 公述人 (public hearing speaker). Omit to include every speaker. ${roleInTagGuidance}`,
  ),
  issue_id: optionalId('issue').describe(
    'Sitting ID of 21 ASCII letters or digits from either search tool, to search within one sitting.',
  ),
  include_full_text: z
    .boolean()
    .optional()
    .describe('Return the whole original speech in place of the excerpt.'),
};
export const meetingInputSchema = z.strictObject({
  ...sharedInputs,
  agenda_limit: count.optional().describe('Agenda items per search hit, default 10.'),
});
export const speechInputSchema = z.strictObject(speechInputs);
export const pageShape = {
  truncated: z.boolean().describe('Additional results are available after this page.'),
  total: z.int().nonnegative().describe('Number of source matches.'),
  returned: z.int().nonnegative().describe('Records on this page.'),
  next_start: z
    .int()
    .positive()
    .nullable()
    .describe('Next one-based source position, or null at the end.'),
  notices: z.array(z.string()).describe('Guidance about the returned records and search options.'),
  source: sourceSchema,
};
export const appliedSchema = z
  .object({
    house: z
      .enum(['representatives', 'councillors', 'conference_committee'])
      .optional()
      .describe('Canonical house filter.'),
    keywords: z.string().optional().describe('Normalized Japanese terms.'),
    meeting_name: z.string().optional().describe('Meeting name filter.'),
    from: z.string().optional().describe('Gregorian first date.'),
    until: z.string().optional().describe('Gregorian last date.'),
    session_from: z.int().optional().describe('First session.'),
    session_to: z.int().optional().describe('Last session.'),
    issue_from: z.int().optional().describe('First issue.'),
    issue_to: z.int().optional().describe('Last issue.'),
    closing_only: z.boolean().describe('Whether only recess sittings were requested.'),
    start: count.describe('Actual source start.'),
    limit: count.describe('Effective page size.'),
    keyword_scope: z
      .enum(['speech_body', 'meeting_header'])
      .nullable()
      .describe('Source field searched with keywords.'),
  })
  .describe('Normalized search filters and page controls.');

function gregorian(value: string | undefined, field: string) {
  if (!value) return;
  const date = parseDietDate(value);
  if (!date)
    throw validationError(
      `${field} must be a real date, as YYYY-MM-DD or a Japanese era date such as 令和7年5月1日.`,
      { reason: 'invalid_filter' },
    );
  return date;
}
/** Return the canonical uppercase ID, the only case NDL accepts, or throw on a malformed shape. */
export function validId(value: string, kind: 'speech' | 'issue') {
  if (!idPatterns[kind].test(value))
    throw validationError(
      kind === 'issue'
        ? 'issue_id must be 21 ASCII letters or digits.'
        : 'speech_id must contain a 21-character issue ID, an underscore, and a 3–4 digit order.',
      { reason: 'invalid_identifier' },
    );
  return value.toUpperCase();
}
function canonicalHouse(value: z.infer<typeof house> | '' | undefined) {
  switch (value) {
    case '':
      return;
    case '衆議院':
      return 'representatives';
    case '参議院':
      return 'councillors';
    case '両院':
    case '両院協議会':
      return 'conference_committee';
    default:
      return value;
  }
}

const textFilters = [
  'keywords',
  'meeting_name',
  'speaker',
  'speaker_group',
  'speaker_position',
] as const;
export type TextFilters = { [field in (typeof textFilters)[number]]?: string | undefined };

const operators = ['AND', 'OR', 'NOT'];
/** Three letters of up to two UTF-16 units each, the longest spelling NFKC turns into an operator. */
const longestOperatorUnits = 6;
function isOperator(term: string) {
  return term.length <= longestOperatorUnits && operators.includes(term.normalize('NFKC'));
}

/**
 * Half-width marks, each followed by the full-width form NDL reads as punctuation. It cuts the query
 * at a half-width #, fails on the other ASCII marks here, and searches ｡ ｢ ｣ ､ literally. Every ASCII
 * mark left out already matches the same records as its full-width form.
 */
const fullWidthForms = new Map(
  Array.from(
    '#＃ &＆ +＋ =＝ %％ \\＼ {｛ }｝ ｡。 ｢「 ｣」 ､、'.matchAll(/(\S)(\S)/gu),
    ([, half, full]) => [half, full] as const,
  ),
);

/** Check the text filters and return each one as it is sent to NDL. */
function searchTerms(input: TextFilters): TextFilters {
  const words = input.keywords?.split(/\s+/u);
  const given = { ...input, keywords: words?.join(' ') };
  if (textFilters.some((field) => /["＂]/u.test(given[field] ?? '')) || words?.some(isOperator)) {
    throw validationError(
      'Quoted phrases and Boolean operators are unsupported. Separate AND terms with spaces and search alternatives separately.',
      { reason: 'unsupported_keyword_syntax' },
    );
  }
  const terms: TextFilters = {};
  for (const field of textFilters) {
    const value = given[field];
    if (value === undefined) continue;
    const term = Array.from(value, (mark) => fullWidthForms.get(mark) ?? mark).join('');
    if (!isSearchable(term))
      throw validationError(
        `${field} has nothing to search for, because NDL ignores its punctuation and symbols. Add letters, kanji, kana or digits.`,
        { reason: 'invalid_filter' },
      );
    terms[field] = term;
  }
  return terms;
}

/** Longest list of alternatives a notice spells out. applied carries every list in full. */
const namedAlternativesLength = 80;
/** Name the alternatives when NDL splits a name, which it does only at half- and full-width spaces. */
function alternativesNotice(field: 'speaker' | 'meeting_name', value: string | undefined) {
  const names = [...new Set(value?.split(/[ \u3000]/u).filter((name) => isSearchable(name)))];
  if (names.length < 2) return [];
  const list = names.join(' or ');
  const searched =
    list.length <= namedAlternativesLength
      ? list
      : `any of the ${names.length} names in applied.${field}`;
  return [
    `${field} searched for ${searched}, because spaces separate alternatives. To search for one name, write it without a space.`,
  ];
}

/** Turn the public filters into an NDL query, the filters to report as applied, and their notices. */
export function makeSearch(
  input: z.infer<typeof speechInputSchema>,
  mode: 'speeches' | 'meetings',
) {
  const from = gregorian(input.from, 'from');
  const until = gregorian(input.until, 'until');
  if (
    (from && until && from > until) ||
    (input.session_from !== undefined &&
      input.session_to !== undefined &&
      input.session_from > input.session_to) ||
    (input.issue_from !== undefined &&
      input.issue_to !== undefined &&
      input.issue_from > input.issue_to)
  ) {
    throw validationError(
      'The first value of a date, session, or issue range must be at or before the last value.',
      { reason: 'invalid_filter' },
    );
  }
  const terms = searchTerms(input);
  const issueId = input.issue_id && validId(input.issue_id, 'issue');
  const normalizedHouse = canonicalHouse(input.house);
  const params = new URLSearchParams();
  const filters = {
    any: terms.keywords,
    nameOfHouse: normalizedHouse && houseNames[normalizedHouse],
    nameOfMeeting: terms.meeting_name,
    from,
    until,
    sessionFrom: input.session_from,
    sessionTo: input.session_to,
    issueFrom: input.issue_from,
    issueTo: input.issue_to,
    speaker: terms.speaker,
    speakerPosition: terms.speaker_position,
    speakerGroup: terms.speaker_group,
    speakerRole: input.speaker_role,
    issueID: issueId,
  };
  for (const [key, value] of Object.entries(filters))
    if (value !== undefined) params.set(key, String(value));
  if (mode === 'meetings') params.set('speechNumber', '0');
  if (params.size === 0)
    throw validationError(
      'Supply a keyword, speaker, meeting, house, session, issue or date filter.',
      { reason: 'missing_search_condition' },
    );
  const start = input.start ?? 1;
  const limit = Math.min(input.limit ?? defaultLimits[mode], 100);
  if (terms.keywords) params.set('searchRange', mode === 'speeches' ? '本文' : '冒頭');
  if (input.closing_only) params.set('closing', 'true');
  params.set('startRecord', String(start));
  params.set('maximumRecords', String(limit));
  const keywordScope: 'speech_body' | 'meeting_header' | null = terms.keywords
    ? mode === 'speeches'
      ? 'speech_body'
      : 'meeting_header'
    : null;
  const applied = {
    keywords: terms.keywords,
    house: normalizedHouse,
    meeting_name: terms.meeting_name,
    from,
    until,
    session_from: input.session_from,
    session_to: input.session_to,
    issue_from: input.issue_from,
    issue_to: input.issue_to,
    closing_only: input.closing_only ?? false,
    start,
    limit,
    keyword_scope: keywordScope,
  };
  const notices = [
    ...(input.limit !== undefined && input.limit > limit ? [clampedNotice(input.limit)] : []),
    ...alternativesNotice('speaker', terms.speaker),
    ...alternativesNotice('meeting_name', terms.meeting_name),
  ];
  return { params, applied, terms, notices, issueId };
}
