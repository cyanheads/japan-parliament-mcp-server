/** @fileoverview Production contract coverage for National Diet reference data. */
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { listReferenceTool } from '@/mcp-server/tools/definitions/list-reference.tool.js';
import { expectSourceData, resultText } from './result-assertions.js';

afterEach(() => vi.unstubAllGlobals());

it('rejects unknown arguments instead of dropping them', async () => {
  const input = { topic: 'houses', unknown: true } as const;
  const result = await runToolContract(listReferenceTool, input);
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { error: { code: -32602, data: { reason: 'invalid_arguments' } } },
  });
  expect(resultText(result)).toContain('unknown');
});

it('publishes the three era boundaries and their source links', async () => {
  const result = await runToolContract(listReferenceTool, { topic: 'eras' });
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    data: {
      eras: [
        { era: '昭和', first_day: '1926-12-25', last_day: '1989-01-07' },
        { era: '平成', first_day: '1989-01-08', last_day: '2019-04-30' },
        { era: '令和', first_day: '2019-05-01', last_day: null },
      ],
    },
  });
  expect(resultText(result)).toMatch(
    /\]\(<?https:\/\/laws\.e-gov\.go\.jp\/law\/431CO0000000143\/>?\)/,
  );
});

it('serves 17 statutory standing committees per house', async () => {
  const result = await runToolContract(listReferenceTool, { topic: 'standing_committees' });
  expectSourceData(result);
  const { data: rows } = listReferenceTool.output.parse(result.structuredContent);
  expect(rows).toHaveLength(34);
  expect(rows).toEqual(
    expect.arrayContaining([
      { house: 'representatives', meeting_name: '安全保障委員会' },
      { house: 'councillors', meeting_name: '外交防衛委員会' },
    ]),
  );
  if (!Array.isArray(rows)) throw new Error('Expected committee rows');
  for (const house of ['representatives', 'councillors']) {
    const committeeNames = new Set(
      rows.flatMap((row) =>
        'meeting_name' in row && row.house === house ? [row.meeting_name] : [],
      ),
    );
    expect(committeeNames.size).toBe(17);
  }
});

it.each([
  ['houses', '両院協議会'],
  ['search_syntax', 'next_start'],
] as const)('returns %s without contacting the source', async (topic, marker) => {
  const fetch = vi.fn(() => {
    throw new Error('Unexpected network request');
  });
  vi.stubGlobal('fetch', fetch);
  const result = await runToolContract(listReferenceTool, { topic });
  expectSourceData(result);
  expect(resultText(result)).toContain(marker);
  expect(fetch).not.toHaveBeenCalled();
});

it.each(['houses', 'search_syntax'] as const)(
  'explains the bicameral filter in %s',
  async (topic) => {
    const result = await runToolContract(listReferenceTool, { topic });
    expectSourceData(result);
    expect(resultText(result)).toContain('joint bicameral sittings');
    expect(resultText(result)).toContain('meeting_name');
  },
);

it.each([
  ['speaker', 'Write one name without a space, because spaces separate OR alternatives.'],
  ['meeting_name', 'Write one name without a space, because spaces separate OR alternatives.'],
  [
    'speaker_position',
    'To find them, leave both filters out, add the role to keywords and confirm it in speaker_label.',
  ],
])('explains how to write %s in search_syntax', async (field, rule) => {
  const result = await runToolContract(listReferenceTool, { topic: 'search_syntax' });
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    data: {
      rules: expect.arrayContaining([{ field, rule: expect.stringContaining(rule) }]),
    },
  });
});

it('says which half-width marks are searched in full width', async () => {
  const result = await runToolContract(listReferenceTool, { topic: 'search_syntax' });
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    data: {
      notes: expect.arrayContaining([
        expect.stringMatching(/# & \+ = % \\ \{ \} ｡ ｢ ｣ ､.*full-width/u),
      ]),
    },
  });
});

it('describes the last search page using the effective limit', async () => {
  const result = await runToolContract(listReferenceTool, { topic: 'search_syntax' });
  expectSourceData(result);
  expect(resultText(result)).toContain('max(1, total - applied.limit + 1)');
});
const cell = (hex: string) => Buffer.from(hex, 'hex');
// The printed Japanese column headings encoded as Shift_JIS.
const headings = [
  '8d9189ef89f18e9f',
  '8fa28f5793fa',
  '89ef8afa8f4997b993fa',
  '89ef8afa',
  '93968f8989ef8afa',
  '898492b7',
];

function sessionTable(rows: string[][]): Response {
  const parts: (string | Buffer)[] = [
    '<table><tr><td>Unrelated table</td></tr></table><table><tr>',
  ];
  for (const heading of headings) parts.push('<th>', cell(heading), '</th>');
  parts.push('</tr>');
  for (const row of rows) {
    parts.push('<tr>');
    for (const value of row) parts.push('<td>', cell(value), '</td>');
    parts.push('<td>100</td><td>100</td><td></td></tr>');
  }
  parts.push('</table>');
  return new Response(Buffer.concat(parts.map((part) => Buffer.from(part))));
}

it('retries an invalid Shift_JIS table and serves each selection from the repaired table', async () => {
  // 第219回（臨時会） with a dissolution date, and 第220回（常会） with no end date.
  const dissolved = [
    '91e632313989f1816997d58e9e89ef816a',
    '97df98612037944e31308c8e323193fa',
    '816997df98612037944e31318c8e203193fa2089f08e55816a',
  ];
  const open = ['91e632323089f181698fed89ef816a', '97df98612038944e20318c8e323393fa', ''];
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(sessionTable([dissolved, open.slice(0, 2)]))
    .mockResolvedValueOnce(sessionTable([dissolved, open]));
  vi.stubGlobal('fetch', fetch);
  const result = await runToolContract(listReferenceTool, { topic: 'sessions' });
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { error: { data: { reason: 'session_table_invalid', retryable: false } } },
  });
  expect(resultText(result)).toContain('jpparl_list_reference with topic sessions');

  const repaired = await runToolContract(listReferenceTool, { topic: 'sessions' });
  expectSourceData(repaired);
  expect(repaired.structuredContent).toMatchObject({
    data: [
      { session: 220, type: '常会', convened_on: '2026-01-23', ended_on: null, dissolved: false },
      {
        session: 219,
        type: '臨時会',
        convened_on: '2025-10-21',
        ended_on: '2025-11-01',
        dissolved: true,
      },
    ],
    source: { name: '衆議院' },
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[1]?.[0]).toBe(
    'https://www.shugiin.go.jp/internet/itdb_annai.nsf/html/statics/shiryo/kaiki.htm',
  );
  const cached = await runToolContract(listReferenceTool, { topic: 'sessions' });
  expectSourceData(cached);
  expect(cached.structuredContent).toEqual(repaired.structuredContent);
  expect(cached.structuredContent).not.toHaveProperty('notices');
  for (const [bounds, expected] of [
    [{ session_from: 219 }, [219]],
    [{ session_to: 220 }, [220]],
    [{ session_from: 219, session_to: 220 }, [220, 219]],
    [{ session_from: 220, session_to: 999 }, [220]],
    [{ session_from: 999 }, []],
  ] as const) {
    const result = await runToolContract(listReferenceTool, { topic: 'sessions', ...bounds });
    expectSourceData(result);
    expect(result.structuredContent).toMatchObject({
      data: expected.map((session) => ({ session })),
      source: { name: '衆議院' },
    });
    if (expected.length === 0)
      expect(result.structuredContent).toHaveProperty('notices', [expect.stringContaining('220')]);
  }
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([
  { topic: 'sessions', session_from: 220, session_to: 219 },
  { topic: 'houses', session_from: 1 },
  { topic: 'search_syntax', session_to: 999 },
] as const)('rejects an inapplicable session range before fetching %j', async (input) => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const result = await runToolContract(listReferenceTool, input);
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { error: { data: { reason: 'invalid_filter', retryable: false } } },
  });
  expect(resultText(result)).toContain('invalid_filter');
  expect(fetch).not.toHaveBeenCalled();
});
