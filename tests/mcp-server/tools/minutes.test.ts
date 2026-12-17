/** @fileoverview Caller contracts for searching and reading National Diet minutes. */
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { getMeetingTool } from '@/mcp-server/tools/definitions/get-meeting.tool.js';
import { searchMeetingsTool } from '@/mcp-server/tools/definitions/search-meetings.tool.js';
import { searchSpeechesTool } from '@/mcp-server/tools/definitions/search-speeches.tool.js';
import { makeSearch } from '@/mcp-server/tools/search-filters.js';
import { expectLinearCost } from '../../helpers/linear-time.js';
import { expectSourceData, resultText } from './result-assertions.js';

const issueID = '121905261X00120251101';
const meetingURL = `https://kokkai.ndl.go.jp/#/${issueID}`;
const pdfURL = 'https://kokkai.ndl.go.jp/minutes/pdf/sample.pdf';
const fetch = vi.fn<typeof globalThis.fetch>();
const textFilters = ['keywords', 'meeting_name', 'speaker', 'speaker_group', 'speaker_position'];
const head =
  '　○本日の会議に付した案件：\r\n　○第一号議案\r\n　　（提出者）\r\n　一、第二号議案\r\n午後一時開議\r\n　発言本文';

function speech(speechOrder: number, body?: string | null) {
  const speechID = `${issueID}_${String(speechOrder).padStart(3, '0')}`;
  return {
    speechID,
    speechOrder,
    speech: body,
    speechURL: `https://kokkai.ndl.go.jp/#/${speechID}`,
  };
}

function meeting() {
  return {
    issueID,
    imageKind: '会議録',
    session: 219,
    nameOfHouse: '参議院',
    nameOfMeeting: '予算委員会',
    issue: '第1号',
    date: '2025-11-01',
    closing: null,
    meetingURL,
    pdfURL,
  };
}

function counts(total: number, returned: number, start = 1, next: number | null = null) {
  return {
    numberOfRecords: total,
    numberOfReturn: returned,
    startRecord: start,
    nextRecordPosition: next,
  };
}

function request(index = 0) {
  return new URL(String(fetch.mock.calls[index]?.[0]));
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});

beforeEach(() => {
  fetch.mockReset();
  fetch.mockImplementation(() => {
    throw new Error('Unexpected fetch');
  });
  vi.stubGlobal('fetch', fetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.useRealTimers();
});

async function settle<T>(operation: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(3000);
  return operation;
}

it('maps speech filters and continues a complete 100-hit source page', async () => {
  const original = `${'前'.repeat(145)}ＡＢＣ${'𠮷'.repeat(495)}`;
  const joint = { ...meeting(), nameOfHouse: '両院' };
  const hits = Array.from({ length: 100 }, (_, index) => ({
    ...joint,
    ...speech(index + 1, index === 0 ? original : null),
    speaker: index === 0 ? '山田太郎' : '山田花子',
    speakerGroup: '日本会',
    speakerPosition: '委員長',
    speakerRole: '参考人',
  }));
  fetch
    .mockResolvedValueOnce(Response.json({ ...counts(101, 100, 1, 101), speechRecord: hits }))
    .mockResolvedValueOnce(
      Response.json({
        ...counts(101, 1, 101),
        speechRecord: [{ ...joint, ...speech(101, '') }],
      }),
    );
  const filters = {
    keywords: ' abc　法案 ',
    house: ' 両院 ',
    meeting_name: '予算 決算',
    from: '令和元年 5月 1日',
    until: '令和七年十一月一日',
    session_to: 219,
    issue_from: 0,
    issue_to: 1,
    closing_only: true,
    issue_id: issueID,
    speaker: '山田 やまだ',
    speaker_group: '日本会',
    speaker_position: '委員',
    speaker_role: '参考人',
    limit: 200,
  };
  const first = await settle(runToolContract(searchSpeechesTool, filters));
  expectSourceData(first);
  expect(request().pathname).toBe('/api/speech');
  expect(Object.fromEntries(request().searchParams)).toEqual({
    any: 'abc 法案',
    nameOfHouse: '両院協議会',
    nameOfMeeting: '予算 決算',
    from: '2019-05-01',
    until: '2025-11-01',
    sessionTo: '219',
    issueFrom: '0',
    issueTo: '1',
    closing: 'true',
    issueID,
    speaker: '山田 やまだ',
    speakerGroup: '日本会',
    speakerPosition: '委員',
    speakerRole: '参考人',
    searchRange: '本文',
    startRecord: '1',
    maximumRecords: '100',
    recordPacking: 'json',
  });
  expect(first.structuredContent).toMatchObject({
    total: 101,
    returned: 100,
    next_start: 101,
    truncated: true,
    applied: { house: 'conference_committee', keyword_scope: 'speech_body', limit: 100 },
    page_matches: {
      speaker: [
        { value: '山田太郎', count: 1 },
        { value: '山田花子', count: 99 },
      ],
    },
    notices: [
      'limit 200 was reduced to 100, the per-call maximum.',
      'speaker searched for 山田 or やまだ, because spaces separate alternatives. To search for one name, write it without a space.',
      'meeting_name searched for 予算 or 決算, because spaces separate alternatives. To search for one name, write it without a space.',
    ],
  });
  const { records, next_start: start } = searchSpeechesTool.output.parse(first.structuredContent);
  expect(records).toHaveLength(100);
  expect(records[0]).toMatchObject({
    character_count: 643,
    closing: null,
    body: {
      kind: 'excerpt',
      basis: 'match',
      cut: true,
      edited_by: 'japan-parliament-mcp-server',
      text: `${'前'.repeat(120)}ＡＢＣ${'𠮷'.repeat(357)}`,
    },
  });
  expect(records[99]).toMatchObject({ body: { kind: 'unavailable', text: null } });
  if (start === null) throw new Error('Expected a continuation');
  const next = await settle(runToolContract(searchSpeechesTool, { ...filters, start }));
  expectSourceData(next);
  expect(request(1).searchParams.get('startRecord')).toBe('101');
  expect(next.structuredContent).toMatchObject({
    returned: 1,
    next_start: null,
    truncated: false,
    records: [{ speaker: null, character_count: 0, body: { kind: 'unavailable', text: '' } }],
  });
});

it('includes pagination recovery when NDL rejects a stale search continuation', async () => {
  fetch.mockResolvedValueOnce(
    Response.json({ message: '(19004) stale position' }, { status: 400 }),
  );
  const result = await settle(runToolContract(searchMeetingsTool, { start: 200 }));
  const recovery =
    'Restart jpparl_search_meetings at start 1 and use the returned next_start values.';
  expect(result).toMatchObject({
    isError: true,
    structuredContent: {
      error: { data: { reason: 'stale_start', retryable: false, recovery: { hint: recovery } } },
    },
  });
  expect(resultText(result)).toContain(recovery);
  expect(resultText(result)).toContain('start 200 is past the last matching record.');
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('uses encoded query bytes including record packing at the exact 2,000-byte boundary', async () => {
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const keywords = `${'法'.repeat(212)}${'a'.repeat(6)}`;
  const accepted = await settle(runToolContract(searchSpeechesTool, { keywords }));
  expectSourceData(accepted);
  expect(request().search.length - 1).toBe(2000);

  const refused = await runToolContract(searchSpeechesTool, { keywords: `${keywords}a` });
  expect(refused).toMatchObject({
    isError: true,
    structuredContent: {
      error: { data: { reason: 'encoded_query_too_long', encoded_bytes: 2001, max_bytes: 2000 } },
    },
  });
  expect(resultText(refused)).toContain('2,000 bytes');
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('serves exact full text, blank optional enum fields, and order-zero metadata without keywords', async () => {
  const body = '　○開会\r\n~~~~\r\n';
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(3, 3),
      speechRecord: [
        { ...meeting(), ...speech(0, body) },
        { ...meeting(), ...speech(1, '') },
        { ...meeting(), ...speech(2) },
      ],
    }),
  );
  const result = await settle(
    runToolContract(searchSpeechesTool, {
      house: ' ',
      speaker_role: '　',
      keywords: '',
      issue_id: issueID,
      include_full_text: true,
    }),
  );
  expectSourceData(result);
  expect(request().searchParams.has('searchRange')).toBe(false);
  expect(request().searchParams.has('speakerRole')).toBe(false);
  expect(result.structuredContent).toMatchObject({
    applied: { keyword_scope: null, include_full_text: true },
    records: [
      { header: true, speaker: null, body: { kind: 'full', text: body } },
      { header: false, character_count: 0, body: { kind: 'full', text: '' } },
      { header: false, character_count: null, body: { kind: 'full', text: null } },
    ],
  });
});

it('returns ordered search guidance for a zero-result envelope that omits rows', async () => {
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const result = await settle(
    runToolContract(searchSpeechesTool, {
      keywords: 'Example １',
      speaker_group: '日本会',
    }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    total: 0,
    returned: 0,
    next_start: null,
    records: [],
    notices: [
      expect.stringContaining('No matching speeches'),
      expect.stringContaining('Try Japanese keywords'),
      expect.stringContaining('printed kanji numerals'),
      expect.stringContaining('official Japanese 会派'),
      expect.stringContaining('jpparl_search_meetings'),
    ],
  });

  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const everyFilter = await settle(
    runToolContract(searchSpeechesTool, {
      keywords: 'Example １',
      speaker: '石破　茂君',
      speaker_group: '日本会',
      speaker_position: '政府参考人',
      limit: 101,
    }),
  );
  expectSourceData(everyFilter);
  expect(everyFilter.structuredContent).toMatchObject({
    total: 0,
    notices: [
      expect.stringContaining('limit 101'),
      expect.stringContaining('speaker searched for 石破 or 茂君,'),
      expect.stringContaining('No matching speeches'),
      expect.stringContaining('Try Japanese keywords'),
      expect.stringContaining('printed kanji numerals'),
      'Use the bare name in speaker, without 君, 氏, 議員 or an office title.',
      expect.stringContaining('official Japanese 会派'),
      'A speech by a 政府参考人 or current 国務大臣 names that role in its speaker tag, not in speaker_position or speaker_role. To find them, leave both filters out, add the role to keywords and confirm it in speaker_label.',
      expect.stringContaining('jpparl_search_meetings'),
    ],
  });
});

const marks = '#&+=%\\{}｡｢｣､';
const widened = '＃＆＋＝％＼｛｝。「」、';

it('searches and reports misread half-width marks in full width in every speech text filter', async () => {
  const row = { ...meeting(), session: 217, nameOfMeeting: '予算委員会' };
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(2, 2),
      speechRecord: [
        { ...row, ...speech(1, `${'前'.repeat(600)}Ｒ＆Ｄ`), speaker: '石破茂' },
        { ...row, ...speech(2, '発言'), speaker: '石破茂一' },
      ],
    }),
  );
  const result = await settle(
    runToolContract(searchSpeechesTool, {
      keywords: `R&D ${marks}`,
      meeting_name: `予算${marks}`,
      speaker: `石破${marks}`,
      speaker_group: `自由${marks}`,
      speaker_position: `大臣${marks}`,
      session_from: 217,
    }),
  );
  expectSourceData(result);
  expect(Object.fromEntries(request().searchParams)).toMatchObject({
    any: `R＆D ${widened}`,
    nameOfMeeting: `予算${widened}`,
    speaker: `石破${widened}`,
    speakerGroup: `自由${widened}`,
    speakerPosition: `大臣${widened}`,
    sessionFrom: '217',
  });
  expect(result.structuredContent).toMatchObject({
    applied: {
      keywords: `R＆D ${widened}`,
      meeting_name: `予算${widened}`,
      speaker: `石破${widened}`,
      speaker_group: `自由${widened}`,
      speaker_position: `大臣${widened}`,
      session_from: 217,
    },
    records: [{ body: { kind: 'excerpt', basis: 'match' } }, { body: { basis: 'opening' } }],
    page_matches: {
      speaker: [
        { value: '石破茂', count: 1 },
        { value: '石破茂一', count: 1 },
      ],
    },
    notices: [],
  });
});

it('searches and reports misread half-width marks in full width in both meeting text filters', async () => {
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const result = await settle(
    runToolContract(searchMeetingsTool, {
      keywords: `予算${marks}`,
      meeting_name: `委員会${marks}`,
    }),
  );
  expectSourceData(result);
  expect(Object.fromEntries(request().searchParams)).toMatchObject({
    any: `予算${widened}`,
    nameOfMeeting: `委員会${widened}`,
  });
  expect(result.structuredContent).toMatchObject({
    applied: { keywords: `予算${widened}`, meeting_name: `委員会${widened}` },
  });
});

it.each([
  ['speech', searchSpeechesTool],
  ['meeting', searchMeetingsTool],
])('refuses a %s page with rows from outside the requested session', async (_kind, tool) => {
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(1, 1),
      speechRecord: [{ ...meeting(), session: 222, ...speech(0, head) }],
    }),
  );
  const result = await settle(
    runToolContract(tool, { keywords: '範囲外検証語', session_from: 217 }),
  );
  expect(result).toMatchObject({
    isError: true,
    structuredContent: {
      error: { data: { reason: 'upstream_response_invalid', retryable: false } },
    },
  });
  expect(resultText(result)).toContain('upstream_response_invalid');
});

it.each(['・ 予算委員会', '予算委員会 ・', '㈱', '〇', '々', '-', '－', '〓', '℉', '😀', 'ﾞ'])(
  'accepts %j, which holds something NDL searches, in every text filter',
  (value) => {
    for (const field of textFilters) {
      const { params, notices } = makeSearch({ [field]: value }, 'speeches');
      expect([...params.values()]).toContain(value);
      expect(notices).toEqual([]);
    }
  },
);

it.each(['・', '、。', '*', '％', '℃', '─', '゛', '#', '｢｣', '・ ＆　※'])(
  'refuses %j, which holds nothing to search for, in every text filter',
  (value) => {
    for (const field of textFilters) {
      expect(() => makeSearch({ [field]: value, session_from: 217 }, 'speeches')).toThrow(
        expect.objectContaining({
          message: `${field} has nothing to search for, because NDL ignores its punctuation and symbols. Add letters, kanji, kana or digits.`,
          data: { reason: 'invalid_filter' },
        }),
      );
    }
  },
);

it.each([
  ['speaker', '石破 茂', ['石破', '茂']],
  ['speaker', '石破　 茂 ・', ['石破', '茂']],
  ['meeting_name', '予算 委員会 決算', ['予算', '委員会', '決算']],
  [
    'meeting_name',
    '政治改革に関する特別委員会 東日本大震災復興特別委員会',
    ['政治改革に関する特別委員会', '東日本大震災復興特別委員会'],
  ],
] as const)('names the alternatives a space makes of %s %j', (field, value, names) => {
  expect(makeSearch({ [field]: value }, 'speeches').notices).toEqual([
    `${field} searched for ${names.join(' or ')}, because spaces separate alternatives. To search for one name, write it without a space.`,
  ]);
});

it.each(['石破茂', '石破茂 ・', '石破\u00a0茂', '石破\t茂', '石破茂 石破茂'])(
  'reads %j as one name',
  (value) => {
    for (const field of ['speaker', 'meeting_name'])
      expect(makeSearch({ [field]: value }, 'speeches').notices).toEqual([]);
  },
);

it('leaves spaces in the other text filters without a notice', () => {
  for (const field of ['keywords', 'speaker_group', 'speaker_position'])
    expect(makeSearch({ [field]: '予算 委員会' }, 'speeches').notices).toEqual([]);
});

it('counts a long list of alternatives and points to the applied filter', () => {
  const names = Array.from({ length: 60 }, (_, index) => `議員${index}`);
  expect(makeSearch({ speaker: names.join(' ') }, 'speeches').notices).toEqual([
    'speaker searched for any of the 60 names in applied.speaker, because spaces separate alternatives. To search for one name, write it without a space.',
  ]);
});

it('explains a spaced meeting name on a page with sittings', async () => {
  fetch.mockResolvedValueOnce(
    Response.json({ ...counts(1, 1), speechRecord: [{ ...meeting(), ...speech(0, head) }] }),
  );
  const result = await settle(
    runToolContract(searchMeetingsTool, { meeting_name: '予算 委員会', limit: 101 }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    returned: 1,
    applied: { meeting_name: '予算 委員会' },
    notices: [
      expect.stringContaining('limit 101'),
      expect.stringContaining('meeting_name searched for 予算 or 委員会,'),
    ],
  });
});

it.each([
  ['Japanese text', '予算'],
  ['Latin letters', 'ab'],
  ['half-width kana', 'ｶﾞ'],
  ['decomposed characters', '\u0301\u0316'],
  ['punctuation', '・、'],
  ['separate terms', '予 '],
])('checks a long %s filter in time linear in its length', (_kind, unit) => {
  expectLinearCost((size) => {
    const value = `予${unit.repeat(size)}`.slice(0, size).trim();
    const search = () => makeSearch({ keywords: value, speaker: value }, 'speeches');
    expect(search().applied.keywords).toHaveLength(value.length);
    return search;
  }, 4);
});

it('refuses a long value with nothing to search for in time linear in its length', () => {
  expectLinearCost((size) => {
    const speaker = '・'.repeat(size);
    return () =>
      expect(() => makeSearch({ speaker }, 'speeches')).toThrow(
        'speaker has nothing to search for',
      );
  }, 4);
});

it('sends other half-width marks, and operator letters inside a longer term, as typed', async () => {
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const keywords = "予!$'()*,-./:;<>?@[]^_`|~算案 and ORDER ＮＯＴＥ";
  const result = await settle(runToolContract(searchSpeechesTool, { keywords }));
  expectSourceData(result);
  expect(request().searchParams.get('any')).toBe(keywords);
  expect(result.structuredContent).toMatchObject({ applied: { keywords } });
});

it.each([
  [
    { keywords: ' ', speaker_role: ' ', closing_only: true },
    'missing_search_condition',
    'Japanese keyword',
  ],
  [{ keywords: '法案 ＯＲ 予算' }, 'unsupported_keyword_syntax', 'space-separated Japanese terms'],
  [{ keywords: '𝐍𝐎𝐓 予算' }, 'unsupported_keyword_syntax', 'space-separated Japanese terms'],
  [{ speaker: '＂石破茂＂' }, 'unsupported_keyword_syntax', 'space-separated Japanese terms'],
  [{ keywords: '予'.repeat(230) }, 'encoded_query_too_long', 'Shorten the Japanese terms'],
  [{ keywords: '・', session_from: 217 }, 'invalid_filter', 'letters, kanji, kana or digits'],
  [{ meeting_name: '、。', session_from: 217 }, 'invalid_filter', 'search_syntax'],
  [{ speaker: '#', keywords: '予算' }, 'invalid_filter', 'speaker has nothing to search for'],
  [{ keywords: '"・"' }, 'unsupported_keyword_syntax', 'space-separated Japanese terms'],
  [{ from: '平成31年5月1日' }, 'invalid_filter', 'search_syntax'],
  [
    { from: `令和7年${' '.repeat(100)}5月1日` },
    'invalid_filter',
    'from must be a real date, as YYYY-MM-DD or a Japanese era date',
  ],
  [{ from: '2025-02-30' }, 'invalid_filter', 'search_syntax'],
  [{ until: '2025/2/30' }, 'invalid_filter', 'until must be a real date'],
  [{ issue_from: 5, issue_to: 1 }, 'invalid_filter', 'search_syntax'],
  [{ issue_id: 'https://kokkai.ndl.go.jp/' }, 'invalid_identifier', 'issue_id'],
  [{ issue_id: '121905261X001202511ﬀ' }, 'invalid_identifier', 'issue_id'],
  [{ house: 'unknown' }, 'invalid_arguments', 'house'],
])('rejects invalid speech arguments %j before fetch', async (input, reason, guidance) => {
  const result = await runToolContract(searchSpeechesTool, input);
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { error: { data: { reason } } },
  });
  expect(resultText(result)).toContain(guidance);
  expect(fetch).not.toHaveBeenCalled();
});

it('retrieves header records without a date predicate and preserves multiline printed agenda entries', async () => {
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(3, 3),
      speechRecord: [
        { ...meeting(), session: 144, ...speech(0, head) },
        { ...meeting(), imageKind: '目次', date: null, pdfURL: null, ...speech(0, null) },
        { ...meeting(), ...speech(0, '○出席委員') },
      ],
    }),
  );
  const result = await settle(
    runToolContract(searchMeetingsTool, { meeting_name: '', house: ' ' }),
  );
  expectSourceData(result);
  expect(Object.fromEntries(request().searchParams)).toEqual({
    maximumRecords: '25',
    recordPacking: 'json',
    speechNumber: '0',
    startRecord: '1',
  });
  expect(result.structuredContent).toMatchObject({
    applied: { keyword_scope: null, speech_order: 0 },
    notices: [
      expect.stringContaining('machine-read'),
      expect.stringContaining('original minutes or PDF'),
    ],
    records: [
      {
        ocr: true,
        pdf_url: pdfURL,
        agenda: {
          status: 'extracted',
          items: ['　○第一号議案\r\n　　（提出者）', '　一、第二号議案'],
          edited_by: 'japan-parliament-mcp-server',
        },
      },
      {
        ocr: true,
        date: null,
        pdf_url: null,
        agenda: {
          status: 'header_unavailable',
          items: [],
          edited_by: null,
          offset: 0,
          total_items: null,
          returned: 0,
          next_offset: null,
        },
      },
      { ocr: false, agenda: { status: 'not_listed', items: [], edited_by: null, total_items: 0 } },
    ],
  });
  expect(resultText(result)).toContain(`](<${pdfURL}>)`);
});

it('expands a 議事日程 cross-reference in meeting search and flags an unresolved one', async () => {
  const pointer = '　議事日程のとおり';
  const scheduled = [
    '　第一　ギャンブル等依存症対策基本法の一部を改正する法律案（衆議院提出）',
    '　第二　社会保険労務士法の一部を\r\n　　改正する法律案（衆議院提出）',
  ];
  const resolved = `○議事日程　第二十九号\r\n　　令和七年六月十八日\r\n　　　午前十時開議\r\n${scheduled.join('\r\n')}\r\n　　　　━━━━━━━━━━━━━\r\n○本日の会議に付した案件\r\n${pointer}\r\n　　　　　─────・─────`;
  const unresolved = `○本日の会議に付した案件\r\n${pointer}\r\n　　　　　─────・─────`;
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(2, 2),
      speechRecord: [
        { ...meeting(), ...speech(0, resolved) },
        { ...meeting(), ...speech(0, unresolved) },
      ],
    }),
  );
  const result = await settle(
    runToolContract(searchMeetingsTool, { keywords: '社会保険労務士法' }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    records: [
      {
        agenda: {
          status: 'extracted',
          items: [scheduled[1]],
          offset: 2,
          total_items: 3,
          next_offset: null,
          edited_by: 'japan-parliament-mcp-server',
        },
      },
      { agenda: { status: 'not_listed', items: [], edited_by: null } },
    ],
    notices: [
      'An agenda was unavailable in one or more headers. Consult the original minutes or PDF.',
    ],
  });
});

it('reads a 議事日程-only header as the meeting agenda', async () => {
  const scheduleID = '100115254X00119470520';
  const items = ['　第一　議長の選挙', '　第二　副議長の選挙'];
  const header = `昭和二十二年五月二十日（火曜日）\r\n　　　午前十時九分開議\r\n　　　　━━━━━━━━━━━━━\r\n　議事日程　第一号\r\n　　昭和二十二年五月二十日\r\n　　　午前十時開議\r\n${items.join('\r\n')}\r\n　　　　━━━━━━━━━━━━━\r\n　　　〔事務総長小林次郎君議長席に着く。〕`;
  const row = (speechOrder: number, body: string) => ({
    ...speech(speechOrder, body),
    speechID: `${scheduleID}_00${speechOrder}`,
  });
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(1, 1),
      meetingRecord: [
        { ...meeting(), issueID: scheduleID, speechRecord: [row(0, header), row(1, '発言')] },
      ],
    }),
  );
  const result = await settle(runToolContract(getMeetingTool, { issue_id: scheduleID }));
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    found: true,
    agenda: { status: 'extracted', items, edited_by: 'japan-parliament-mcp-server' },
  });
  expect(getMeetingTool.output.parse(result.structuredContent).notices).not.toContain(
    'An agenda was unavailable in this header. Consult the original minutes or PDF.',
  );
});

it('pages the complete expanded agenda independently of the speech order', async () => {
  const id = '121905261X00920251101';
  const first = '　議事日程のとおり';
  const second = '　第一　附帶決議';
  const third = '　第二　新規法案\r\n　　（内閣提出）';
  const header = [
    '議事日程　第一号',
    second,
    third,
    '──',
    '本日の会議に付した案件',
    first,
    '──',
  ].join('\r\n');
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(1, 1),
      meetingRecord: [
        {
          ...meeting(),
          issueID: id,
          speechRecord: [
            { ...speech(0, header), speechID: `${id}_000` },
            { ...speech(15, '發言'), speechID: `${id}_015` },
          ],
        },
      ],
    }),
  );
  const outline = await settle(
    runToolContract(getMeetingTool, { issue_id: id, limit: 1, agenda_limit: 1 }),
  );
  expectSourceData(outline);
  expect(outline.structuredContent).toMatchObject({
    next_order: 15,
    agenda: { offset: 0, total_items: 3, returned: 1, next_offset: 1, items: [first] },
  });
  const text = await settle(
    runToolContract(getMeetingTool, {
      issue_id: id,
      limit: 1,
      include_text: true,
      start_order: 15,
      agenda_offset: 1,
      agenda_limit: 2,
    }),
  );
  expectSourceData(text);
  expect(text.structuredContent).toMatchObject({
    start_order: 15,
    next_order: null,
    speeches: [{ text: '發言' }],
    agenda: { offset: 1, total_items: 3, returned: 2, next_offset: null, items: [second, third] },
  });
  const afterEnd = await settle(
    runToolContract(getMeetingTool, { issue_id: id, agenda_offset: 8 }),
  );
  expectSourceData(afterEnd);
  expect(afterEnd.structuredContent).toMatchObject({
    agenda: {
      status: 'extracted',
      edited_by: 'japan-parliament-mcp-server',
      offset: 8,
      total_items: 3,
      returned: 0,
      next_offset: null,
      items: [],
    },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('starts a bounded meeting-search agenda at the first item containing every folded term', async () => {
  const header =
    '出席者\r\n本日の會議に付した案件\r\n○附帶決議\r\n○北方領土\r\n○北方領土の附帶決議\r\n○閉會\r\n──';
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(2, 1, 1, 2),
      speechRecord: [{ ...meeting(), ...speech(0, header) }],
    }),
  );
  const result = await settle(
    runToolContract(searchMeetingsTool, { keywords: '北方領土 付帯決議', agenda_limit: 1 }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    total: 2,
    returned: 1,
    next_start: 2,
    records: [
      {
        agenda: {
          offset: 2,
          total_items: 4,
          returned: 1,
          next_offset: 3,
          items: ['○北方領土の附帶決議'],
        },
      },
    ],
  });
  expect(request().searchParams.get('any')).toBe('北方領土 付帯決議');
  expect(request().searchParams.has('agenda_limit')).toBe(false);
});

it('uses the agenda defaults and falls back to the start when terms occur outside a single item', async () => {
  const id = '121905261X00820251101';
  const metadata = { ...meeting(), issueID: id };
  const items = Array.from({ length: 51 }, (_, index) => `○${index + 1}号議案`);
  const header = ['出席者', '本日の会議に付した案件', ...items, '──'].join('\n');
  const row = { ...speech(0, header), speechID: `${id}_000` };
  fetch
    .mockResolvedValueOnce(
      Response.json({ ...counts(1, 1), speechRecord: [{ ...metadata, ...row }] }),
    )
    .mockResolvedValueOnce(
      Response.json({ ...counts(1, 1), meetingRecord: [{ ...metadata, speechRecord: [row] }] }),
    );
  const search = await settle(
    runToolContract(searchMeetingsTool, { keywords: '2号議案 51号議案 出席者' }),
  );
  expectSourceData(search);
  expect(search.structuredContent).toMatchObject({
    records: [
      {
        agenda: {
          offset: 0,
          total_items: 51,
          returned: 10,
          next_offset: 10,
          items: items.slice(0, 10),
        },
      },
    ],
  });
  const lookup = await settle(runToolContract(getMeetingTool, { issue_id: id }));
  expectSourceData(lookup);
  expect(lookup.structuredContent).toMatchObject({
    agenda: {
      offset: 0,
      total_items: 51,
      returned: 50,
      next_offset: 50,
      items: items.slice(0, 50),
    },
  });
});

it('rejects invalid agenda inputs before asking NDL', async () => {
  const lookup = await settle(
    runToolContract(getMeetingTool, { issue_id: issueID, agenda_offset: -1 }),
  );
  const meetings = await settle(runToolContract(searchMeetingsTool, { agenda_limit: 0 }));
  expect(lookup.isError).toBe(true);
  expect(resultText(lookup)).toContain('agenda_offset');
  expect(resultText(lookup)).toContain('invalid_arguments');
  expect(meetings.isError).toBe(true);
  expect(resultText(meetings)).toContain('agenda_limit');
  expect(resultText(meetings)).toContain('invalid_arguments');
  expect(searchSpeechesTool.input.safeParse({ keywords: '付則', agenda_limit: 1 }).success).toBe(
    false,
  );
  expect(fetch).not.toHaveBeenCalled();
});

const mixed = '　一、日程第四より第六までの請願及びロッ\r\n　　キード事件の徹底解明に関する請願';
const overlap = '　一、日程第五より第七まで';
const all = '　以下議事日程のとおり';
const nextListed = '　一、委員会の審査及び調査を閉会中も継続するの件';
const named = '　一、日程第五　通学路の整備に関する請願';
const petitions = [
  '　第四　豪雪対策に関する請願',
  '　第五　通学路の整備に関する請願',
  '　第六　災害復旧に関する\r\n　　請願',
  '　第七　北方領土復帰実現に関する請願',
];
const scheduleEntries = [
  '　第九　製塩施設法案（内閣提出、\r\n　衆議院送付）（委員長報告）',
  '　第一〇　航空法案\r\n　（内閣提出）',
  '　第九七　木谷川砂防工事施行に関\r\nする請願（委員長報告）',
  '　第九八　天郷川砂防工事施行に関する請願',
  '　　　　　（物価問題等に関する特別委員会）',
  '　　　一　物価安定対策の確立に関する請願',
];

it.each([
  {
    name: 'a mixed petition range with overlapping pointers and a titled entry',
    id: '108015254X01819770609',
    keywords: '豪雪対策',
    header: [
      '議事日程　第一号',
      ...petitions,
      '──',
      '○本日の会議に付した案件',
      named,
      mixed,
      overlap,
      all,
      nextListed,
      '──',
    ],
    items: [named, mixed, petitions[0], petitions[2], overlap, petitions[3], all, nextListed],
    searchOffset: 2,
  },
  {
    name: 'schedule titles wrapped at the base indent or to its left, and a deep committee heading',
    id: '101315254X06119520703',
    keywords: '製塩施設法案',
    header: ['議事日程　第二号', ...scheduleEntries, '──'],
    items: scheduleEntries,
    searchOffset: 0,
  },
])(
  'returns $name in meeting lookup and search',
  async ({ id, keywords, header, items, searchOffset }) => {
    const metadata = { ...meeting(), issueID: id };
    const row = { ...speech(0, header.join('\r\n')), speechID: `${id}_000` };
    fetch.mockResolvedValueOnce(
      Response.json({ ...counts(1, 1), meetingRecord: [{ ...metadata, speechRecord: [row] }] }),
    );
    fetch.mockResolvedValueOnce(
      Response.json({ ...counts(1, 1), speechRecord: [{ ...metadata, ...row }] }),
    );
    const agenda = { status: 'extracted', items, edited_by: 'japan-parliament-mcp-server' };
    const lookup = await settle(runToolContract(getMeetingTool, { issue_id: id, limit: 1 }));
    expectSourceData(lookup);
    const search = await settle(runToolContract(searchMeetingsTool, { keywords, limit: 1 }));
    expectSourceData(search);
    expect(lookup.structuredContent).toMatchObject({ agenda });
    expect(search.structuredContent).toMatchObject({
      records: [{ agenda: { ...agenda, offset: searchOffset, items: items.slice(searchOffset) } }],
    });
  },
);

it.each(['keywords', 'meeting_name'])(
  'refuses a sitting search whose %s has nothing to search for before asking NDL',
  async (field) => {
    const result = await runToolContract(searchMeetingsTool, { [field]: '・', session_from: 217 });
    expect(result).toMatchObject({
      isError: true,
      structuredContent: {
        error: {
          data: {
            reason: 'invalid_filter',
            recovery: { hint: expect.stringContaining('jpparl_search_meetings') },
          },
        },
      },
    });
    expect(resultText(result)).toContain(`${field} has nothing to search for,`);
    expect(fetch).not.toHaveBeenCalled();
  },
);

it('searches only the meeting header and returns a normal miss', async () => {
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const result = await settle(runToolContract(searchMeetingsTool, { keywords: '法案' }));
  expectSourceData(result);
  expect(request().searchParams.get('searchRange')).toBe('冒頭');
  expect(result.structuredContent).toMatchObject({
    total: 0,
    returned: 0,
    next_start: null,
    records: [],
    applied: { keyword_scope: 'meeting_header', speech_order: 0 },
    notices: [expect.stringContaining('jpparl_search_speeches')],
  });
});

it('rejects a malformed result envelope and exposes only safe recovery', async () => {
  fetch.mockResolvedValueOnce(
    Response.json({ ...counts(1, 1), prose: 'Upstream private fixture' }),
  );
  const result = await settle(
    runToolContract(searchMeetingsTool, { keywords: '表示しない検索語' }),
  );
  expect(result).toMatchObject({
    isError: true,
    structuredContent: {
      error: {
        data: {
          reason: 'upstream_response_invalid',
          retryable: false,
        },
      },
    },
  });
  expect(resultText(result)).toContain(
    'Use jpparl_search_meetings again when the source response is available.',
  );
  expect(resultText(result)).not.toMatch(/Upstream private fixture|表示しない検索語/);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it.each([
  {
    name: 'speech search with omitted speechRecord',
    bad: counts(5, 0),
    good: counts(0, 0),
    call: () => runToolContract(searchSpeechesTool, { keywords: '空頁検証語' }),
  },
  {
    name: 'meeting search with empty speechRecord',
    bad: { ...counts(5, 0), speechRecord: [] },
    good: { ...counts(0, 0), speechRecord: [] },
    call: () => runToolContract(searchMeetingsTool, { keywords: '空頁会議検証語' }),
  },
])('rejects a positive-total empty page in $name without caching', async ({ bad, good, call }) => {
  fetch.mockResolvedValueOnce(Response.json(bad)).mockResolvedValueOnce(Response.json(good));
  const rejected = await settle(call());
  expect(rejected).toMatchObject({
    isError: true,
    structuredContent: {
      error: { data: { reason: 'upstream_response_invalid', retryable: false } },
    },
  });
  const recovered = await settle(call());
  expectSourceData(recovered);
  expect(recovered.structuredContent).toMatchObject({ total: 0, returned: 0, records: [] });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('pages the nested outline and follows real speech orders across text pages', async () => {
  const firstText = '　○発言\r\n第二行\r\n';
  const rows = Array.from({ length: 501 }, (_, index) => speech(index + 2, '発言')).reverse();
  rows.push(speech(1, firstText), speech(0, head));
  const emptyIndex = rows.findIndex((row) => row.speechOrder === 100);
  rows[emptyIndex] = speech(100, '');
  const nullIndex = rows.findIndex((row) => row.speechOrder === 101);
  rows[nullIndex] = speech(101, null);
  const gapIndex = rows.findIndex((row) => row.speechOrder === 102);
  rows.splice(gapIndex, 1);
  fetch.mockResolvedValueOnce(
    Response.json({ ...counts(1, 1), meetingRecord: [{ ...meeting(), speechRecord: rows }] }),
  );

  const outline = await settle(
    runToolContract(getMeetingTool, { issue_id: issueID, speech_id: '　' }),
  );
  expectSourceData(outline);
  expect(request().pathname).toBe('/api/meeting');
  expect(Object.fromEntries(request().searchParams)).toEqual({
    issueID,
    maximumRecords: '1',
    recordPacking: 'json',
  });
  expect(outline.structuredContent).toMatchObject({
    found: true,
    mode: 'outline',
    total_speeches: 502,
    returned: 50,
    start_order: 0,
    limit: 50,
    next_order: 50,
    truncated: true,
    agenda: { status: 'extracted' },
  });
  const { speeches, next_order: nextOutlineOrder } = getMeetingTool.output.parse(
    outline.structuredContent,
  );
  expect(speeches).toHaveLength(50);
  if (!Array.isArray(speeches)) throw new Error('Expected speech metadata');
  expect(speeches[0]).toMatchObject({ speech_order: 0, header: true });
  expect(speeches[49]).toMatchObject({ speech_order: 49 });
  for (const row of speeches) expect(row).not.toHaveProperty('text');

  if (nextOutlineOrder == null) throw new Error('Expected an outline continuation');
  const second = await settle(
    runToolContract(getMeetingTool, {
      issue_id: issueID,
      start_order: nextOutlineOrder,
      limit: 150,
    }),
  );
  expectSourceData(second);
  expect(second.structuredContent).toMatchObject({
    mode: 'outline',
    total_speeches: 502,
    returned: 100,
    start_order: 50,
    next_order: 151,
    limit: 100,
    agenda: { status: 'extracted' },
    notices: ['limit 150 was reduced to 100, the per-call maximum.'],
  });

  const tail = await settle(
    runToolContract(getMeetingTool, { issue_id: issueID, start_order: 501 }),
  );
  expectSourceData(tail);
  expect(tail.structuredContent).toMatchObject({
    mode: 'outline',
    returned: 2,
    next_order: null,
    truncated: false,
    speeches: [{ speech_order: 501 }, { speech_order: 502 }],
  });

  const page = await settle(
    runToolContract(getMeetingTool, { speech_id: `${issueID}_0002`, limit: 150 }),
  );
  expectSourceData(page);
  expect(page.structuredContent).toMatchObject({
    mode: 'text',
    returned: 100,
    start_order: 2,
    next_order: 103,
    limit: 100,
    notices: [
      'limit 150 was reduced to 100, the per-call maximum.',
      expect.stringContaining('text is unavailable'),
    ],
  });
  const {
    speeches: pageRows,
    next_order,
    limit,
  } = getMeetingTool.output.parse(page.structuredContent);
  if (!Array.isArray(pageRows)) throw new Error('Expected speech text rows');
  expect(pageRows[0]).toMatchObject({ speech_id: `${issueID}_002`, text: '発言' });
  expect(pageRows[98]).toMatchObject({ speech_order: 100, text: '' });
  expect(pageRows[99]).toMatchObject({ speech_order: 101, text: null });

  if (next_order == null || limit == null) throw new Error('Expected a continuation and page size');
  const next = await settle(
    runToolContract(getMeetingTool, {
      issue_id: issueID,
      include_text: true,
      start_order: next_order,
      limit,
    }),
  );
  expectSourceData(next);
  expect(next.structuredContent).toMatchObject({
    start_order: 103,
    returned: 100,
    next_order: 203,
  });
  const exact = await settle(
    runToolContract(getMeetingTool, { speech_id: `${issueID}_0001`, limit: 1 }),
  );
  expectSourceData(exact);
  expect(exact.structuredContent).toMatchObject({
    speeches: [{ speech_id: `${issueID}_001`, text: firstText }],
  });

  const missingSpeech = await settle(
    runToolContract(getMeetingTool, { speech_id: `${issueID}_0102` }),
  );
  expectSourceData(missingSpeech);
  expect(missingSpeech.structuredContent).toMatchObject({
    found: false,
    reason: 'speech_not_found',
    issue_id: issueID,
    speech_id: `${issueID}_0102`,
    meeting_url: meetingURL,
    guidance:
      'Use jpparl_get_meeting with this issue_id to see available speech IDs and orders. Continue with next_order as start_order.',
  });
  for (const start_order of [102, 503]) {
    const missingOrder = await settle(
      runToolContract(getMeetingTool, { issue_id: issueID, start_order }),
    );
    expectSourceData(missingOrder);
    expect(missingOrder.structuredContent).toMatchObject({
      found: false,
      reason: 'order_not_found',
      issue_id: issueID,
      start_order,
      meeting_url: meetingURL,
      guidance:
        'Use jpparl_get_meeting with this issue_id to see available speech orders. Continue with next_order as start_order.',
    });
  }
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('carries the requested start_order when the issue ID has no meeting', async () => {
  const unknown = '121905261X00120251102';
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const result = await settle(
    runToolContract(getMeetingTool, { issue_id: unknown, include_text: true, start_order: 12 }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    found: false,
    reason: 'meeting_not_found',
    issue_id: unknown,
    start_order: 12,
    guidance: expect.stringContaining('jpparl_search_meetings'),
  });
  expect(result.structuredContent).not.toHaveProperty('meeting_url');
});

it('uppercases a lowercase issue ID before searching speeches', async () => {
  const upper = '121905261X00120251104';
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const result = await settle(
    runToolContract(searchSpeechesTool, { issue_id: upper.toLowerCase() }),
  );
  expectSourceData(result);
  expect(request().searchParams.get('issueID')).toBe(upper);
  expect(result.structuredContent).toMatchObject({ applied: { issue_id: upper } });
});

it('defaults speech search to 10 records and meeting search to 25', async () => {
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  fetch.mockResolvedValueOnce(Response.json(counts(0, 0)));
  const speeches = await settle(runToolContract(searchSpeechesTool, { keywords: '消費税' }));
  expectSourceData(speeches);
  expect(request().searchParams.get('maximumRecords')).toBe('10');
  expect(speeches.structuredContent).toMatchObject({ applied: { limit: 10 } });
  const meetings = await settle(runToolContract(searchMeetingsTool, { keywords: '消費税' }));
  expectSourceData(meetings);
  expect(request(1).searchParams.get('maximumRecords')).toBe('25');
  expect(meetings.structuredContent).toMatchObject({ applied: { limit: 25 } });
});

it('uppercases a lowercase speech ID before reading the meeting', async () => {
  const upper = '121905261X00120251105';
  const row = (speechOrder: number) => ({
    ...speech(speechOrder, '発言'),
    speechID: `${upper}_00${speechOrder}`,
  });
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(1, 1),
      meetingRecord: [{ ...meeting(), issueID: upper, speechRecord: [row(0), row(1)] }],
    }),
  );
  const result = await settle(
    runToolContract(getMeetingTool, { speech_id: `${upper.toLowerCase()}_001` }),
  );
  expectSourceData(result);
  expect(request().searchParams.get('issueID')).toBe(upper);
  expect(result.structuredContent).toMatchObject({
    found: true,
    start_order: 1,
    speeches: [{ speech_id: `${upper}_001`, text: '発言' }],
  });
});

it('opens an empty meeting roster at the default text position', async () => {
  const emptyID = '121905261X00120251103';
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(1, 1),
      meetingRecord: [{ ...meeting(), issueID: emptyID, speechRecord: [] }],
    }),
  );
  const result = await settle(
    runToolContract(getMeetingTool, { issue_id: emptyID, include_text: true }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    found: true,
    mode: 'text',
    returned: 0,
    total_speeches: 0,
    start_order: 0,
    limit: 10,
    next_order: null,
    truncated: false,
    speeches: [],
  });
  const outline = await settle(runToolContract(getMeetingTool, { issue_id: emptyID }));
  expectSourceData(outline);
  expect(outline.structuredContent).toMatchObject({
    found: true,
    mode: 'outline',
    returned: 0,
    total_speeches: 0,
    start_order: null,
    limit: 50,
    next_order: null,
    truncated: false,
    speeches: [],
  });
});

it('uses exact order zero as the default text start when a roster has no header', async () => {
  const headerlessId = '121905261X00120251106';
  const rows = [4, 2].map((order) => ({
    ...speech(order, '発言'),
    speechID: `${headerlessId}_00${order}`,
  }));
  fetch.mockResolvedValueOnce(
    Response.json({
      ...counts(1, 1),
      meetingRecord: [{ ...meeting(), issueID: headerlessId, speechRecord: rows }],
    }),
  );
  const result = await settle(
    runToolContract(getMeetingTool, { issue_id: headerlessId, include_text: true }),
  );
  expectSourceData(result);
  expect(result.structuredContent).toMatchObject({
    found: false,
    reason: 'order_not_found',
    start_order: 0,
  });
  const outline = await settle(
    runToolContract(getMeetingTool, { issue_id: headerlessId, limit: 1 }),
  );
  expectSourceData(outline);
  expect(outline.structuredContent).toMatchObject({
    found: true,
    mode: 'outline',
    start_order: 2,
    next_order: 4,
    speeches: [{ speech_order: 2 }],
  });
});

it.each([
  [{}, 'invalid_lookup_options', 'exactly one ID'],
  [{ issue_id: issueID, speech_id: `${issueID}_000` }, 'invalid_lookup_options', 'exactly one ID'],
  [{ issue_id: 'bad', speech_id: `${issueID}_001` }, 'invalid_lookup_options', 'exactly one ID'],
  [{ issue_id: issueID, limit: 0 }, 'invalid_arguments', 'limit'],
  [{ speech_id: `${issueID}_001`, start_order: 1 }, 'invalid_lookup_options', 'include_text'],
  [{ speech_id: `${issueID}_001`, include_text: false }, 'invalid_lookup_options', 'include_text'],
  [{ speech_id: `${issueID}_01` }, 'invalid_identifier', 'speech_id'],
])('rejects invalid meeting lookup arguments %j before fetch', async (input, reason, guidance) => {
  const result = await runToolContract(getMeetingTool, input);
  expect(result).toMatchObject({
    isError: true,
    structuredContent: { error: { data: { reason } } },
  });
  expect(resultText(result)).toContain(guidance);
  expect(fetch).not.toHaveBeenCalled();
});
